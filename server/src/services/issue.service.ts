import {
  AssignmentStatus,
  IssueCategory,
  IssueLocationType,
  IssuePriority,
  IssueStatus,
  Prisma,
  SpamStatus,
} from '@prisma/client';
import { ALGO, CATEGORY_DEFAULT_PRIORITY } from '../config/algorithms';
import { prisma } from '../config/db';
import { isApproverRole, isCampusAdmin } from '../middleware/auth';
import { generateComplaintId } from '../utils/complaintId';
import { AppError, UnprocessableError } from '../utils/errors';
import { classifyMaintenanceIssue } from './aiClassifier.service';
import { createNotification, notifyAdmins } from './notification.service';
import { evaluateIssueSpam } from './spam/spamScorer';

export type TransitionActor = 'ADMIN' | 'ASSIGNED_STAFF';

const TRANSITIONS: Record<IssueStatus, Partial<Record<IssueStatus, TransitionActor[]>>> = {
  PENDING: { ASSIGNED: ['ADMIN'], REJECTED: ['ADMIN'] },
  ASSIGNED: { IN_PROGRESS: ['ASSIGNED_STAFF', 'ADMIN'], PENDING: ['ASSIGNED_STAFF', 'ADMIN'] },
  IN_PROGRESS: { ON_HOLD: ['ASSIGNED_STAFF', 'ADMIN'], RESOLVED: ['ASSIGNED_STAFF', 'ADMIN'] },
  ON_HOLD: { IN_PROGRESS: ['ASSIGNED_STAFF', 'ADMIN'] },
  RESOLVED: { CLOSED: ['ADMIN'], PENDING: ['ADMIN'] },
  CLOSED: { PENDING: ['ADMIN'] },
  REJECTED: { PENDING: ['ADMIN'] },
};

export function canTransitionIssue(from: IssueStatus, to: IssueStatus, actor: TransitionActor): boolean {
  return TRANSITIONS[from]?.[to]?.includes(actor) ?? false;
}

export async function findDuplicateIssues(params: {
  classroomId?: string;
  buildingId?: string;
  locationType?: IssueLocationType;
  category: IssueCategory;
  classroomFacilityId?: string;
  description: string;
}) {
  const windowCutoff = new Date(Date.now() - ALGO.duplicate.windowHours * 3600 * 1000);
  const simThreshold = ALGO.duplicate.similarity;

  if (params.classroomId) {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        complaint_id: string;
        status: IssueStatus;
        description: string;
        created_at: Date;
        sim: number;
      }>
    >`
      SELECT id, complaint_id, status, description, created_at,
             GREATEST(similarity(description, ${params.description}), word_similarity(${params.description}, description)) AS sim
      FROM maintenance_issues
      WHERE classroom_id = ${params.classroomId}::uuid
        AND category = ${params.category}::"IssueCategory"
        AND created_at > ${windowCutoff}
        AND status NOT IN ('CLOSED', 'REJECTED')
        AND (
          (${params.classroomFacilityId ?? null}::uuid IS NOT NULL AND classroom_facility_id = ${params.classroomFacilityId ?? null}::uuid)
          OR GREATEST(similarity(description, ${params.description}), word_similarity(${params.description}, description)) > ${simThreshold}
        )
      ORDER BY sim DESC
      LIMIT ${ALGO.duplicate.maxResults}
    `;
    return rows.map((r) => ({
      id: r.id,
      complaintId: r.complaint_id,
      status: r.status,
      description: r.description,
      createdAt: r.created_at,
      similarity: Number(r.sim),
    }));
  }

  if (params.buildingId && params.locationType) {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        complaint_id: string;
        status: IssueStatus;
        description: string;
        created_at: Date;
        sim: number;
      }>
    >`
      SELECT id, complaint_id, status, description, created_at,
             GREATEST(similarity(description, ${params.description}), word_similarity(${params.description}, description)) AS sim
      FROM maintenance_issues
      WHERE classroom_id IS NULL
        AND building_id = ${params.buildingId}::uuid
        AND location_type = ${params.locationType}::"IssueLocationType"
        AND category = ${params.category}::"IssueCategory"
        AND created_at > ${windowCutoff}
        AND status NOT IN ('CLOSED', 'REJECTED')
        AND GREATEST(similarity(description, ${params.description}), word_similarity(${params.description}, description)) > ${simThreshold}
      ORDER BY sim DESC
      LIMIT ${ALGO.duplicate.maxResults}
    `;
    return rows.map((r) => ({
      id: r.id,
      complaintId: r.complaint_id,
      status: r.status,
      description: r.description,
      createdAt: r.created_at,
      similarity: Number(r.sim),
    }));
  }

  return [];
}

export async function createMaintenanceIssue(params: {
  reportedBy: string;
  locationType: IssueLocationType;
  buildingId?: string;
  floorId?: string;
  classroomId?: string;
  locationDescription?: string;
  classroomFacilityId?: string;
  duplicateOf?: string;
  category?: IssueCategory;
  aiPredictedCategory?: IssueCategory;
  aiConfidence?: number;
  aiSummary?: string;
  isSafetyHazard?: boolean;
  makesRoomUnusable?: boolean;
  description: string;
  imageUrls: string[];
  imageBuffers?: Array<{ mimeType: string; buffer: Buffer }>;
  skipImageModeration?: boolean;
}) {
  let resolvedBuildingId = params.buildingId;
  let resolvedFloorId = params.floorId ?? null;
  let facilityName: string | undefined;

  if (params.locationType === 'CLASSROOM') {
    if (!params.classroomId) {
      throw new AppError(400, 'classroomId is required when locationType is CLASSROOM.', 'CLASSROOM_REQUIRED');
    }
    const classroom = await prisma.classroom.findFirst({
      where: { id: params.classroomId, deletedAt: null },
      include: { floor: true },
    });
    if (!classroom) {
      throw new AppError(404, 'Classroom not found.', 'CLASSROOM_NOT_FOUND');
    }
    // Derive buildingId and floorId from classroom so they can never disagree
    resolvedBuildingId = classroom.floor.buildingId;
    resolvedFloorId = classroom.floorId;

    if (params.classroomFacilityId) {
      const cf = await prisma.classroomFacility.findFirst({
        where: { id: params.classroomFacilityId, classroomId: classroom.id },
        include: { facility: true },
      });
      if (!cf) {
        throw new AppError(400, 'Selected facility does not belong to this classroom.', 'INVALID_FACILITY');
      }
      facilityName = cf.facility.name;
    }
  } else {
    if (!resolvedBuildingId) {
      throw new AppError(400, 'buildingId is required for non-classroom issues.', 'BUILDING_REQUIRED');
    }
    if (!params.locationDescription?.trim()) {
      throw new AppError(400, 'locationDescription is required for non-classroom issues.', 'LOCATION_DESCRIPTION_REQUIRED');
    }
    if (params.classroomId || params.classroomFacilityId) {
      throw new AppError(400, 'classroomId/classroomFacilityId must be omitted for non-classroom issues.', 'INVALID_LOCATION');
    }
  }

  // Run Stage 1-5 spam pipeline before AI classification so rejected requests fail fast
  const spam = await evaluateIssueSpam({
    userId: params.reportedBy,
    description: params.description,
    locationDescription: params.locationDescription,
    isSafetyHazard: Boolean(params.isSafetyHazard),
    imageBuffers: params.imageBuffers,
    skipImageModeration: params.skipImageModeration,
  });

  let finalCategory = params.category;
  let aiPredictedCategory = params.aiPredictedCategory ?? null;
  let aiConfidence = params.aiConfidence ?? null;
  let aiSummary = params.aiSummary ?? null;

  if (!finalCategory) {
    const aiRes = await classifyMaintenanceIssue({
      description: params.description,
      locationType: params.locationType,
      facilityName,
      isSafetyHazard: params.isSafetyHazard,
      images: params.imageBuffers,
    });
    finalCategory = aiRes.predictedCategory;
    aiPredictedCategory = aiRes.predictedCategory;
    aiConfidence = aiRes.confidence;
    aiSummary = aiRes.aiSummary;
  }

  const priority: IssuePriority = params.isSafetyHazard
    ? 'CRITICAL'
    : CATEGORY_DEFAULT_PRIORITY[finalCategory];

  const created = await prisma.$transaction(async (tx) => {
    const complaintId = await generateComplaintId(tx);

    const issue = await tx.maintenanceIssue.create({
      data: {
        complaintId,
        reportedBy: params.reportedBy,
        buildingId: resolvedBuildingId!,
        floorId: resolvedFloorId,
        classroomId: params.classroomId ?? null,
        locationType: params.locationType,
        locationDescription: params.locationDescription ?? null,
        classroomFacilityId: params.classroomFacilityId ?? null,
        duplicateOf: params.duplicateOf ?? null,
        category: finalCategory!,
        aiPredictedCategory,
        aiConfidence,
        aiSummary,
        priority,
        isSafetyHazard: Boolean(params.isSafetyHazard),
        makesRoomUnusable: Boolean(params.makesRoomUnusable),
        status: 'PENDING',
        description: params.description,
        spamScore: spam.spamScore,
        spamStatus: spam.spamStatus,
        spamReasons: spam.spamReasons ?? Prisma.JsonNull,
        textHash: spam.textHash,
      },
      include: {
        building: true,
        floor: true,
        classroom: true,
      },
    });

    if (params.imageUrls.length > 0) {
      await tx.issueImage.createMany({
        data: params.imageUrls.map((url, idx) => ({
          issueId: issue.id,
          imageUrl: url,
          imageType: 'REPORTED',
          phash: spam.imagePhashes[idx] ?? null,
          uploadedBy: params.reportedBy,
        })),
      });
    }

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: null,
        toStatus: 'PENDING',
        changedBy: params.reportedBy,
        note: 'Complaint submitted',
      },
    });

    let assignedStaffId: string | null = null;
    let assignedStaffName: string | null = null;
    let finalStatus = issue.status;

    if (spam.spamStatus !== 'QUARANTINED') {
      const candidates = await tx.maintenanceStaff.findMany({
        where: {
          isAvailable: true,
          user: { isActive: true },
        },
        include: {
          user: { select: { id: true, fullName: true } },
          assignments: {
            where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] } },
            select: { id: true },
          },
        },
      });

      const matching = candidates
        .filter((s) => {
          if (s.assignments.length >= s.maxActiveTasks) return false;
          if (s.specializations.length === 0) return true;
          return (
            s.specializations.includes(finalCategory!) ||
            (aiPredictedCategory !== null && s.specializations.includes(aiPredictedCategory))
          );
        })
        .sort((a, b) => {
          const aExact = a.specializations.includes(finalCategory!) ? 0 : 1;
          const bExact = b.specializations.includes(finalCategory!) ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          if (a.assignments.length !== b.assignments.length) {
            return a.assignments.length - b.assignments.length;
          }
          const aSpecCount = a.specializations.length || 99;
          const bSpecCount = b.specializations.length || 99;
          return aSpecCount - bSpecCount;
        });

      const bestStaff = matching[0];
      if (bestStaff) {
        const deadlineDate = new Date(Date.now() + ALGO.slaHours[priority] * 3600 * 1000);
        await tx.staffAssignment.create({
          data: {
            issueId: issue.id,
            staffId: bestStaff.id,
            assignedBy: params.reportedBy,
            deadline: deadlineDate,
            assignmentStatus: 'ASSIGNED',
          },
        });

        await tx.maintenanceIssue.update({
          where: { id: issue.id },
          data: { status: 'ASSIGNED' },
        });

        await tx.issueStatusHistory.create({
          data: {
            issueId: issue.id,
            fromStatus: 'PENDING',
            toStatus: 'ASSIGNED',
            changedBy: params.reportedBy,
            note: `Auto-routed to ${bestStaff.user.fullName} (${finalCategory!.replace(/_/g, ' ')})`,
          },
        });

        await createNotification(
          {
            userId: bestStaff.user.id,
            type: 'ISSUE_ASSIGNED',
            title: `New Repair Assigned (${complaintId})`,
            message: `${finalCategory!.replace(/_/g, ' ')} reported in ${issue.classroom?.roomCode ?? issue.building.name}.`,
            referenceType: 'ISSUE',
            referenceId: issue.id,
          },
          tx
        );

        assignedStaffId = bestStaff.id;
        assignedStaffName = bestStaff.user.fullName;
        finalStatus = 'ASSIGNED';
      }

      const reporter = await tx.user.findUnique({
        where: { id: params.reportedBy },
        select: { departmentCode: true },
      });
      const deptCode = issue.classroom?.departmentCode ?? reporter?.departmentCode ?? null;
      const routedHod = deptCode
        ? await tx.user.findFirst({
            where: { role: 'HOD', departmentCode: deptCode, isActive: true },
            select: { id: true, fullName: true },
          })
        : null;

      await notifyAdmins(
        {
          type: 'ISSUE_CREATED',
          title: `New ${priority} Issue (${complaintId})`,
          message: `${finalCategory.replace(/_/g, ' ')} reported in ${issue.classroom?.roomCode ?? issue.building.name}.`,
          referenceType: 'ISSUE',
          referenceId: issue.id,
          departmentCode: deptCode,
        },
        tx
      );

      return {
        ...issue,
        status: finalStatus,
        assignedStaffId,
        assignedStaffName,
        reporterDepartmentCode: deptCode,
        routedToHodId: routedHod?.id ?? null,
        routedToHodName: routedHod?.fullName ?? null,
      };
    }

    return {
      ...issue,
      status: finalStatus,
      assignedStaffId,
      assignedStaffName,
      reporterDepartmentCode: null,
      routedToHodId: null,
      routedToHodName: null,
    };
  });

  // Never expose internal spam fields to the reporter on creation
  const { spamScore: _ss, spamStatus: _st, spamReasons: _sr, textHash: _th, ...publicIssue } = created;
  return {
    ...publicIssue,
    ...(created.spamStatus === 'QUARANTINED' ? { displayStatus: 'Under review' } : {}),
  };
}

export async function listIssuesEDF(params: {
  role: string;
  userId: string;
  departmentCode?: string | null;
  status?: IssueStatus;
  priority?: IssuePriority;
  category?: IssueCategory;
  buildingId?: string;
  search?: string;
  limit?: number;
}) {
  const limit = Math.min(params.limit ?? 50, 100);
  const conditions: Prisma.Sql[] = [];

  if (params.role === 'MAINTENANCE_STAFF') {
    conditions.push(
      Prisma.sql`i.spam_status IN ('CLEAN', 'FLAGGED')`,
      Prisma.sql`EXISTS (
        SELECT 1 FROM staff_assignments sa
        JOIN maintenance_staff ms ON ms.id = sa.staff_id
        WHERE sa.issue_id = i.id
          AND ms.user_id = ${params.userId}::uuid
          AND sa.assignment_status IN ('ASSIGNED', 'ACCEPTED', 'ON_HOLD', 'COMPLETED')
          AND (
            cardinality(ms.specializations) = 0
            OR i.category = ANY(ms.specializations)
            OR (i.ai_predicted_category IS NOT NULL AND i.ai_predicted_category = ANY(ms.specializations))
          )
      )`
    );
  } else if (params.role === 'HOD') {
    if (params.departmentCode) {
      conditions.push(
        Prisma.sql`(c.department_code = ${params.departmentCode} OR u.department_code = ${params.departmentCode} OR i.reported_by = ${params.userId}::uuid)`
      );
    } else {
      conditions.push(Prisma.sql`i.reported_by = ${params.userId}::uuid`);
    }
  } else if (params.role === 'ADMIN' || params.role === 'DEAN') {
    conditions.push(Prisma.sql`i.spam_status IN ('CLEAN', 'FLAGGED')`);
  } else {
    conditions.push(Prisma.sql`i.reported_by = ${params.userId}::uuid`);
  }

  if (params.status) conditions.push(Prisma.sql`i.status = ${params.status}::"IssueStatus"`);
  if (params.priority) conditions.push(Prisma.sql`i.priority = ${params.priority}::"IssuePriority"`);
  if (params.category) conditions.push(Prisma.sql`i.category = ${params.category}::"IssueCategory"`);
  if (params.buildingId) conditions.push(Prisma.sql`i.building_id = ${params.buildingId}::uuid`);
  if (params.search?.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(Prisma.sql`(i.complaint_id ILIKE ${q} OR i.description ILIKE ${q})`);
  }

  const whereClause =
    conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      complaint_id: string;
      reported_by: string;
      building_id: string;
      floor_id: string | null;
      classroom_id: string | null;
      status: IssueStatus;
      priority: IssuePriority;
      category: IssueCategory;
      ai_predicted_category: IssueCategory | null;
      location_type: IssueLocationType;
      location_description: string | null;
      description: string;
      is_safety_hazard: boolean;
      makes_room_unusable: boolean;
      created_at: Date;
      due_at: Date;
      is_overdue: boolean;
      building_name: string;
      room_code: string | null;
      reporter_name: string;
      reporter_department_code: string | null;
      assigned_staff_id: string | null;
      assigned_staff_name: string | null;
      routed_to_hod_id: string | null;
      routed_to_hod_name: string | null;
      assignment_id: string | null;
      assignment_status: AssignmentStatus | null;
      spam_status: SpamStatus;
      spam_score: number | null;
      spam_reasons: unknown;
    }>
  >`
    SELECT i.id, i.complaint_id, i.reported_by, i.building_id, i.floor_id, i.classroom_id,
           i.status, i.priority, i.category, i.ai_predicted_category, i.location_type,
           i.location_description, i.description, i.is_safety_hazard, i.makes_room_unusable,
           i.created_at,
           i.spam_status, i.spam_score::float8 AS spam_score, i.spam_reasons,
           COALESCE(
             a.deadline,
             i.created_at + CASE i.priority
               WHEN 'CRITICAL' THEN interval '4 hours'
               WHEN 'HIGH' THEN interval '24 hours'
               WHEN 'MEDIUM' THEN interval '72 hours'
               ELSE interval '7 days'
             END
           ) AS due_at,
           (COALESCE(
             a.deadline,
             i.created_at + CASE i.priority
               WHEN 'CRITICAL' THEN interval '4 hours'
               WHEN 'HIGH' THEN interval '24 hours'
               WHEN 'MEDIUM' THEN interval '72 hours'
               ELSE interval '7 days'
             END
           ) < now()
            AND i.status IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD')) AS is_overdue,
           b.name AS building_name,
           c.room_code,
           u.full_name AS reporter_name,
           u.department_code AS reporter_department_code,
           a.staff_id AS assigned_staff_id,
           su.full_name AS assigned_staff_name,
           hod.id AS routed_to_hod_id,
           hod.full_name AS routed_to_hod_name,
           a.id AS assignment_id,
           a.assignment_status
    FROM maintenance_issues i
    JOIN buildings b ON b.id = i.building_id
    LEFT JOIN classrooms c ON c.id = i.classroom_id
    JOIN users u ON u.id = i.reported_by
    LEFT JOIN LATERAL (
      SELECT sa.id, sa.staff_id, sa.assignment_status, sa.deadline
      FROM staff_assignments sa
      WHERE sa.issue_id = i.id
        AND sa.assignment_status IN ('ASSIGNED', 'ACCEPTED', 'ON_HOLD', 'COMPLETED')
      ORDER BY sa.assigned_at DESC
      LIMIT 1
    ) a ON true
    LEFT JOIN maintenance_staff ms ON ms.id = a.staff_id
    LEFT JOIN users su ON su.id = ms.user_id
    LEFT JOIN LATERAL (
      SELECT hu.id, hu.full_name
      FROM users hu
      WHERE hu.role = 'HOD'
        AND hu.is_active = true
        AND hu.department_code = COALESCE(c.department_code, u.department_code)
      LIMIT 1
    ) hod ON true
    ${whereClause}
    ORDER BY
      CASE WHEN i.status IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD') THEN 0 ELSE 1 END ASC,
      due_at ASC,
      i.is_safety_hazard DESC,
      i.created_at ASC
    LIMIT ${limit}
  `;

  return rows.map((r) => ({
    id: r.id,
    complaintId: r.complaint_id,
    reportedBy: r.reported_by,
    buildingId: r.building_id,
    floorId: r.floor_id,
    classroomId: r.classroom_id,
    status: r.status,
    priority: r.priority,
    category: r.category,
    aiPredictedCategory: r.ai_predicted_category,
    locationType: r.location_type,
    locationDescription: r.location_description,
    description: r.description,
    isSafetyHazard: r.is_safety_hazard,
    makesRoomUnusable: r.makes_room_unusable,
    createdAt: r.created_at,
    dueAt: r.due_at,
    isOverdue: r.is_overdue,
    buildingName: r.building_name,
    roomCode: r.room_code,
    reporterName: r.reporter_name,
    reporterDepartmentCode: r.reporter_department_code,
    assignedStaffId: r.assigned_staff_id,
    assignedStaffName: r.assigned_staff_name,
    routedToHodId: r.routed_to_hod_id,
    routedToHodName: r.routed_to_hod_name,
    assignmentId: r.assignment_id,
    assignmentStatus: r.assignment_status,
    ...(params.role === 'ADMIN'
      ? {
          spamStatus: r.spam_status,
          spamScore: r.spam_score,
          spamReasons: r.spam_reasons,
        }
      : r.spam_status === 'QUARANTINED'
      ? { displayStatus: 'Under review' }
      : {}),
  }));
}

const OPEN_ISSUE_STATUSES: IssueStatus[] = ['PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'];

async function applyFacilityAndRoomLinkage(
  tx: Prisma.TransactionClient,
  issue: {
    id: string;
    classroomId: string | null;
    classroomFacilityId: string | null;
    makesRoomUnusable: boolean;
  },
  options?: { blockRoom?: boolean; maintenanceUntil?: Date | null }
): Promise<boolean> {
  if (issue.classroomFacilityId) {
    await tx.classroomFacility.update({
      where: { id: issue.classroomFacilityId },
      data: { isOperational: false },
    });
  }

  const shouldBlockRoom = Boolean((issue.makesRoomUnusable || options?.blockRoom) && issue.classroomId);
  if (shouldBlockRoom && issue.classroomId) {
    const room = await tx.classroom.findUnique({
      where: { id: issue.classroomId },
      select: { status: true, maintenanceSource: true },
    });
    if (room && !(room.status === 'UNDER_MAINTENANCE' && room.maintenanceSource === 'MANUAL')) {
      await tx.classroom.update({
        where: { id: issue.classroomId },
        data: {
          status: 'UNDER_MAINTENANCE',
          maintenanceSource: 'ISSUE',
          ...(options?.maintenanceUntil !== undefined ? { maintenanceUntil: options.maintenanceUntil } : {}),
        },
      });
    }
    return true;
  }
  return false;
}

async function restoreFacilityAndRoomLinkage(
  tx: Prisma.TransactionClient,
  issue: {
    id: string;
    classroomId: string | null;
    classroomFacilityId: string | null;
    roomBlocked: boolean;
  }
) {
  if (issue.classroomFacilityId) {
    const otherOpenFacilityIssues = await tx.maintenanceIssue.count({
      where: {
        id: { not: issue.id },
        classroomFacilityId: issue.classroomFacilityId,
        status: { in: OPEN_ISSUE_STATUSES },
      },
    });
    if (otherOpenFacilityIssues === 0) {
      await tx.classroomFacility.update({
        where: { id: issue.classroomFacilityId },
        data: { isOperational: true },
      });
    }
  }

  if (issue.roomBlocked && issue.classroomId) {
    const otherBlockingIssues = await tx.maintenanceIssue.count({
      where: {
        id: { not: issue.id },
        classroomId: issue.classroomId,
        roomBlocked: true,
        status: { in: OPEN_ISSUE_STATUSES },
      },
    });
    if (otherBlockingIssues === 0) {
      const room = await tx.classroom.findUnique({
        where: { id: issue.classroomId },
        select: { status: true, maintenanceSource: true },
      });
      // Never auto-restore MANUAL maintenance
      if (room && room.status === 'UNDER_MAINTENANCE' && room.maintenanceSource === 'ISSUE') {
        await tx.classroom.update({
          where: { id: issue.classroomId },
          data: {
            status: 'ACTIVE',
            maintenanceSource: null,
            maintenanceUntil: null,
          },
        });
      }
    }
  }
}

export async function assignStaffToIssue(params: {
  issueId: string;
  staffId: string;
  assignedBy: string;
  actorRole?: string;
  actorDepartmentCode?: string | null;
  deadline?: string;
  overrideWorkload?: boolean;
  blockRoom?: boolean;
  maintenanceUntil?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const issue = await tx.maintenanceIssue.findUnique({
      where: { id: params.issueId },
      include: { classroom: true },
    });
    if (!issue) {
      throw new AppError(404, 'Maintenance issue not found.', 'ISSUE_NOT_FOUND');
    }
    if (
      params.actorRole === 'HOD' &&
      issue.classroom?.departmentCode &&
      issue.classroom.departmentCode !== params.actorDepartmentCode
    ) {
      throw new AppError(403, 'HODs can only assign issues in their own department.', 'FORBIDDEN');
    }
    if (issue.status === 'RESOLVED' || issue.status === 'CLOSED' || issue.status === 'REJECTED') {
      throw new UnprocessableError(`Cannot assign staff to an issue in ${issue.status} status.`);
    }

    const staff = await tx.maintenanceStaff.findUnique({
      where: { id: params.staffId },
      include: { user: true },
    });
    if (!staff || !staff.user.isActive) {
      throw new AppError(404, 'Maintenance staff member not found or inactive.', 'STAFF_NOT_FOUND');
    }
    if (!staff.isAvailable && !params.overrideWorkload) {
      throw new UnprocessableError('Selected staff member is currently unavailable.', 'STAFF_UNAVAILABLE');
    }
    const matchesCategory =
      staff.specializations.includes(issue.category) ||
      (issue.aiPredictedCategory !== null && staff.specializations.includes(issue.aiPredictedCategory));
    if (staff.specializations.length > 0 && !matchesCategory) {
      throw new UnprocessableError(
        'Selected staff member does not have the required expertise for this complaint category.',
        'STAFF_SPECIALTY_MISMATCH'
      );
    }

    const activeTasks = await tx.staffAssignment.count({
      where: {
        staffId: staff.id,
        assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] },
      },
    });
    if (activeTasks >= staff.maxActiveTasks && !params.overrideWorkload) {
      throw new UnprocessableError(
        `Staff member has reached maximum active tasks (${activeTasks}/${staff.maxActiveTasks}).`,
        'STAFF_WORKLOAD_EXCEEDED'
      );
    }

    // Mark any previous active assignment as REASSIGNED
    await tx.staffAssignment.updateMany({
      where: {
        issueId: issue.id,
        assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] },
      },
      data: { assignmentStatus: 'REASSIGNED' },
    });

    const deadlineDate = params.deadline
      ? new Date(params.deadline)
      : new Date(Date.now() + ALGO.slaHours[issue.priority] * 3600 * 1000);

    const assignment = await tx.staffAssignment.create({
      data: {
        issueId: issue.id,
        staffId: staff.id,
        assignedBy: params.assignedBy,
        deadline: deadlineDate,
        assignmentStatus: 'ASSIGNED',
      },
    });

    const roomBlocked = await applyFacilityAndRoomLinkage(tx, issue, {
      blockRoom: params.blockRoom,
      maintenanceUntil: params.maintenanceUntil ? new Date(params.maintenanceUntil) : undefined,
    });

    const updatedIssue = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: {
        status: 'ASSIGNED',
        ...(roomBlocked ? { roomBlocked: true } : {}),
      },
    });

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: issue.status,
        toStatus: 'ASSIGNED',
        changedBy: params.assignedBy,
        note: `Assigned to ${staff.user.fullName}`,
      },
    });

    await createNotification(
      {
        userId: staff.userId,
        type: 'ISSUE_ASSIGNED',
        title: `New Task Assigned (${issue.complaintId})`,
        message: `You have been assigned ${issue.complaintId} (${issue.priority}).`,
        referenceType: 'ISSUE',
        referenceId: issue.id,
      },
      tx
    );

    await createNotification(
      {
        userId: issue.reportedBy,
        type: 'ISSUE_STATUS_UPDATED',
        title: `Issue ${issue.complaintId} Assigned`,
        message: `Your complaint ${issue.complaintId} has been assigned to ${staff.user.fullName}.`,
        referenceType: 'ISSUE',
        referenceId: issue.id,
      },
      tx
    );

    return { issue: updatedIssue, assignment };
  });
}

export async function updateIssueStatus(params: {
  issueId: string;
  toStatus: IssueStatus;
  actorId: string;
  actorRole: string;
  note?: string;
  resolutionNotes?: string;
  repairImageUrls?: string[];
}) {
  return prisma.$transaction(async (tx) => {
    const issue = await tx.maintenanceIssue.findUnique({
      where: { id: params.issueId },
      include: {
        classroom: true,
        assignments: {
          where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] } },
          include: { staff: true },
        },
      },
    });

    if (!issue) {
      throw new AppError(404, 'Maintenance issue not found.', 'ISSUE_NOT_FOUND');
    }

    const activeAssignment = issue.assignments[0];
    let actor: TransitionActor;

    if (isCampusAdmin(params.actorRole as any)) {
      actor = 'ADMIN';
    } else if (params.actorRole === 'HOD') {
      actor = 'ADMIN';
    } else if (
      params.actorRole === 'MAINTENANCE_STAFF' &&
      activeAssignment &&
      activeAssignment.staff.userId === params.actorId
    ) {
      actor = 'ASSIGNED_STAFF';
    } else {
      throw new AppError(403, 'You are not authorized to update this issue.', 'FORBIDDEN');
    }

    if (!canTransitionIssue(issue.status, params.toStatus, actor)) {
      throw new UnprocessableError(
        `Transition from ${issue.status} to ${params.toStatus} is not allowed for ${actor}.`,
        'INVALID_TRANSITION'
      );
    }

    if (params.toStatus === 'ON_HOLD' && !params.note?.trim()) {
      throw new AppError(400, 'A reason note is required when putting an issue ON_HOLD.', 'NOTE_REQUIRED');
    }
    if (params.toStatus === 'REJECTED' && !params.note?.trim()) {
      throw new AppError(400, 'A rejection reason is required.', 'NOTE_REQUIRED');
    }
    if (params.toStatus === 'RESOLVED' && !params.resolutionNotes?.trim()) {
      throw new AppError(400, 'Resolution notes are required to mark an issue RESOLVED.', 'RESOLUTION_NOTES_REQUIRED');
    }

    // Sync active assignment status
    if (activeAssignment) {
      if (params.toStatus === 'IN_PROGRESS') {
        await tx.staffAssignment.update({
          where: { id: activeAssignment.id },
          data: {
            assignmentStatus: 'ACCEPTED',
            acceptedAt: activeAssignment.acceptedAt ?? new Date(),
          },
        });
      } else if (params.toStatus === 'ON_HOLD') {
        await tx.staffAssignment.update({
          where: { id: activeAssignment.id },
          data: { assignmentStatus: 'ON_HOLD' },
        });
      } else if (params.toStatus === 'RESOLVED') {
        await tx.staffAssignment.update({
          where: { id: activeAssignment.id },
          data: { assignmentStatus: 'COMPLETED' },
        });
      } else if (params.toStatus === 'PENDING') {
        await tx.staffAssignment.update({
          where: { id: activeAssignment.id },
          data: {
            assignmentStatus: actor === 'ASSIGNED_STAFF' ? 'DECLINED' : 'REASSIGNED',
            declineReason: actor === 'ASSIGNED_STAFF' ? params.note ?? null : null,
          },
        });
      }
    }

    const updated = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: {
        status: params.toStatus,
        ...(params.toStatus === 'RESOLVED'
          ? {
              resolutionNotes: params.resolutionNotes ?? null,
              resolvedAt: new Date(),
            }
          : {}),
        ...(params.toStatus === 'CLOSED' ? { closedAt: new Date() } : {}),
      },
    });

    if (params.toStatus === 'RESOLVED' || params.toStatus === 'CLOSED' || params.toStatus === 'REJECTED') {
      await restoreFacilityAndRoomLinkage(tx, issue);
    }

    if (params.repairImageUrls && params.repairImageUrls.length > 0) {
      await tx.issueImage.createMany({
        data: params.repairImageUrls.map((url) => ({
          issueId: issue.id,
          imageUrl: url,
          imageType: 'REPAIR_COMPLETED',
          uploadedBy: params.actorId,
        })),
      });
    }

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: issue.status,
        toStatus: params.toStatus,
        changedBy: params.actorId,
        note: params.note ?? params.resolutionNotes ?? null,
      },
    });

    await createNotification(
      {
        userId: issue.reportedBy,
        type: params.toStatus === 'RESOLVED' ? 'ISSUE_RESOLVED' : 'ISSUE_STATUS_UPDATED',
        title: `Issue ${issue.complaintId}: ${params.toStatus}`,
        message: `Your complaint ${issue.complaintId} is now ${params.toStatus}.`,
        referenceType: 'ISSUE',
        referenceId: issue.id,
      },
      tx
    );

    return updated;
  });
}

export async function reopenIssue(params: {
  issueId: string;
  actorId: string;
  actorRole: string;
  actorDepartmentCode?: string | null;
  note?: string;
}) {
  if (!isApproverRole(params.actorRole as any)) {
    throw new AppError(403, 'Only Dean, HOD, or Admin can reopen issues.', 'FORBIDDEN');
  }

  return prisma.$transaction(async (tx) => {
    const issue = await tx.maintenanceIssue.findUnique({
      where: { id: params.issueId },
      include: { classroom: true },
    });
    if (!issue) {
      throw new AppError(404, 'Maintenance issue not found.', 'ISSUE_NOT_FOUND');
    }
    if (
      params.actorRole === 'HOD' &&
      issue.classroom?.departmentCode &&
      issue.classroom.departmentCode !== params.actorDepartmentCode
    ) {
      throw new AppError(403, 'HODs can only reopen issues in their own department.', 'FORBIDDEN');
    }
    if (issue.status !== 'RESOLVED' && issue.status !== 'CLOSED') {
      throw new UnprocessableError(
        `Only RESOLVED or CLOSED issues can be reopened (current: ${issue.status}).`,
        'INVALID_TRANSITION'
      );
    }

    if (issue.classroomFacilityId) {
      await tx.classroomFacility.update({
        where: { id: issue.classroomFacilityId },
        data: { isOperational: false },
      });
    }

    const updated = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: {
        status: 'PENDING',
        resolvedAt: null,
        closedAt: null,
        roomBlocked: false,
      },
    });

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: issue.status,
        toStatus: 'PENDING',
        changedBy: params.actorId,
        note: params.note?.trim() || 'Issue reopened',
      },
    });

    await createNotification(
      {
        userId: issue.reportedBy,
        type: 'ISSUE_REOPENED',
        title: `Issue ${issue.complaintId} Reopened`,
        message: `Your complaint ${issue.complaintId} was reopened for further action.`,
        referenceType: 'ISSUE',
        referenceId: issue.id,
      },
      tx
    );

    return updated;
  });
}

export async function declineAssignment(params: {
  assignmentId: string;
  actorId: string;
  reason: string;
}) {
  if (!params.reason?.trim()) {
    throw new AppError(400, 'A decline reason is required.', 'REASON_REQUIRED');
  }

  return prisma.$transaction(async (tx) => {
    const assignment = await tx.staffAssignment.findUnique({
      where: { id: params.assignmentId },
      include: {
        staff: { include: { user: true } },
        issue: { include: { classroom: true } },
      },
    });
    if (!assignment) {
      throw new AppError(404, 'Assignment not found.', 'ASSIGNMENT_NOT_FOUND');
    }
    if (assignment.staff.userId !== params.actorId) {
      throw new AppError(403, 'You can only decline your own assignments.', 'FORBIDDEN');
    }
    if (assignment.assignmentStatus !== 'ASSIGNED' && assignment.assignmentStatus !== 'ACCEPTED') {
      throw new UnprocessableError(
        `Cannot decline an assignment in ${assignment.assignmentStatus} status.`,
        'INVALID_ASSIGNMENT_STATE'
      );
    }

    const updatedAssignment = await tx.staffAssignment.update({
      where: { id: assignment.id },
      data: {
        assignmentStatus: 'DECLINED',
        declineReason: params.reason.trim(),
      },
    });

    const updatedIssue = await tx.maintenanceIssue.update({
      where: { id: assignment.issueId },
      data: { status: 'PENDING' },
    });

    await tx.issueStatusHistory.create({
      data: {
        issueId: assignment.issueId,
        fromStatus: assignment.issue.status,
        toStatus: 'PENDING',
        changedBy: params.actorId,
        note: `Assignment declined by ${assignment.staff.user.fullName}: ${params.reason.trim()}`,
      },
    });

    await notifyAdmins(
      {
        type: 'ASSIGNMENT_DECLINED',
        title: `Assignment Declined (${assignment.issue.complaintId})`,
        message: `${assignment.staff.user.fullName} declined ${assignment.issue.complaintId}. Reason: ${params.reason.trim()}`,
        referenceType: 'ISSUE',
        referenceId: assignment.issueId,
        departmentCode: assignment.issue.classroom?.departmentCode,
      },
      tx
    );

    return { assignment: updatedAssignment, issue: updatedIssue };
  });
}

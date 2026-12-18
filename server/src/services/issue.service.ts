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

    if (spam.spamStatus !== 'QUARANTINED') {
      await notifyAdmins(
        {
          type: 'ISSUE_CREATED',
          title: `New ${priority} Issue (${complaintId})`,
          message: `${finalCategory.replace(/_/g, ' ')} reported in ${issue.classroom?.roomCode ?? issue.building.name}.`,
          referenceType: 'ISSUE',
          referenceId: issue.id,
        },
        tx
      );
    }

    return issue;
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
          AND (cardinality(ms.specializations) = 0 OR i.category = ANY(ms.specializations))
      )`
    );
  } else if (params.role === 'ADMIN') {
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
      status: IssueStatus;
      priority: IssuePriority;
      category: IssueCategory;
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
      assigned_staff_name: string | null;
      assignment_id: string | null;
      assignment_status: AssignmentStatus | null;
      spam_status: SpamStatus;
      spam_score: number | null;
      spam_reasons: unknown;
    }>
  >`
    SELECT i.id, i.complaint_id, i.status, i.priority, i.category, i.location_type,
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
           (COALESCE(a.deadline, i.created_at + interval '7 days') < now()
            AND i.status IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD')) AS is_overdue,
           b.name AS building_name,
           c.room_code,
           u.full_name AS reporter_name,
           su.full_name AS assigned_staff_name,
           a.id AS assignment_id,
           a.assignment_status
    FROM maintenance_issues i
    JOIN buildings b ON b.id = i.building_id
    LEFT JOIN classrooms c ON c.id = i.classroom_id
    JOIN users u ON u.id = i.reported_by
    LEFT JOIN staff_assignments a
      ON a.issue_id = i.id AND a.assignment_status IN ('ASSIGNED', 'ACCEPTED', 'ON_HOLD')
    LEFT JOIN maintenance_staff ms ON ms.id = a.staff_id
    LEFT JOIN users su ON su.id = ms.user_id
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
    status: r.status,
    priority: r.priority,
    category: r.category,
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
    assignedStaffName: r.assigned_staff_name,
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

export async function assignStaffToIssue(params: {
  issueId: string;
  staffId: string;
  assignedBy: string;
  deadline?: string;
  overrideWorkload?: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const issue = await tx.maintenanceIssue.findUnique({
      where: { id: params.issueId },
      include: { classroom: true },
    });
    if (!issue) {
      throw new AppError(404, 'Maintenance issue not found.', 'ISSUE_NOT_FOUND');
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
    if (
      staff.specializations.length > 0 &&
      !staff.specializations.includes(issue.category)
    ) {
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

    const updatedIssue = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: { status: 'ASSIGNED' },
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

    if (params.actorRole === 'ADMIN') {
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

import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { IssueCategory, IssueLocationType, IssuePriority, IssueStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { authenticateJWT, authorizeRoles, isApproverRole } from '../middleware/auth';
import { uploadImagesMiddleware, ValidatedUpload, validateAndSaveImages } from '../middleware/upload';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import { classifyMaintenanceIssue } from '../services/aiClassifier.service';
import {
  assignStaffToIssue,
  createMaintenanceIssue,
  declineAssignment,
  findDuplicateIssues,
  listIssuesEDF,
  reopenIssue,
  updateIssueStatus,
} from '../services/issue.service';
import {
  appealSpamRejection,
  getSpamQueue,
  getSpamStats,
  reviewSpamIssue,
} from '../services/spam/spamReview.service';
import { assertIssueImagesValid } from '../services/spam/imageModeration';
import { AppError } from '../utils/errors';
import { param } from '../utils/params';

const router = Router();
router.use(authenticateJWT);

// 1. AI Issue Classification (context + up to 5 images)
router.post('/issues/classify', uploadImagesMiddleware, async (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    const description = String(req.body?.description ?? '').trim();
    if (!description) {
      throw new AppError(400, 'Description is required for issue classification.', 'DESCRIPTION_REQUIRED');
    }

    if (files && files.length > 0) {
      await assertIssueImagesValid(
        files.map((f) => ({ mimeType: f.mimetype, buffer: f.buffer })),
        { requirePhoto: false }
      );
    }

    const result = await classifyMaintenanceIssue({
      description,
      locationType: req.body?.locationType,
      facilityName: req.body?.facilityName,
      isSafetyHazard: req.body?.isSafetyHazard === 'true' || req.body?.isSafetyHazard === true,
      images: files?.map((f) => ({ mimeType: f.mimetype, buffer: f.buffer })),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// 2. Duplicate Report Check (warn, never block)
router.get('/issues/duplicates', async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    if (!q.category || !q.description) {
      res.json({ duplicates: [] });
      return;
    }

    const duplicates = await findDuplicateIssues({
      classroomId: q.classroomId,
      buildingId: q.buildingId,
      locationType: q.locationType as IssueLocationType | undefined,
      category: q.category as IssueCategory,
      classroomFacilityId: q.classroomFacilityId,
      description: q.description,
    });

    res.json({ duplicates });
  } catch (err) {
    next(err);
  }
});

// 3. Authenticated Issue Image Serving (never public URLs)
router.get('/issues/images/file/:filename', async (req, res, next) => {
  try {
    const filename = path.basename(param(req.params.filename));
    const imageUrl = `/api/issues/images/file/${filename}`;

    const img = await prisma.issueImage.findFirst({
      where: { imageUrl },
      include: {
        issue: {
          include: {
            assignments: {
              where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD', 'COMPLETED'] } },
              include: { staff: true },
            },
          },
        },
      },
    });

    if (!img) throw new AppError(404, 'Image not found.');

    const isAdmin = isApproverRole(req.user!.role);
    const isReporter = img.issue.reportedBy === req.user!.id;
    const isAssignedStaff = img.issue.assignments.some((a) => a.staff.userId === req.user!.id);

    if (!isAdmin && !isReporter && !isAssignedStaff) {
      throw new AppError(403, 'You are not authorized to view this issue image.', 'FORBIDDEN');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(path.join(env.uploadDir, 'issues', filename));
  } catch (err) {
    next(err);
  }
});

// 4. Complaint Tracker (registered BEFORE /issues/:id)
router.get('/issues/track/:complaintId', async (req, res, next) => {
  try {
    const issue = await prisma.maintenanceIssue.findUnique({
      where: { complaintId: param(req.params.complaintId).trim().toUpperCase() },
      include: {
        building: { select: { name: true, code: true } },
        floor: { select: { floorName: true, floorNumber: true } },
        classroom: { select: { roomCode: true, roomNumber: true } },
        reporter: { select: { id: true, fullName: true, email: true } },
        images: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: { fullName: true, role: true } } },
        },
        assignments: {
          where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD', 'COMPLETED'] } },
          include: {
            staff: {
              include: { user: { select: { id: true, fullName: true, phone: true } } },
            },
          },
        },
      },
    });

    if (!issue) throw new AppError(404, 'Complaint not found.', 'COMPLAINT_NOT_FOUND');

    const isAdmin = isApproverRole(req.user!.role);
    const isReporter = issue.reportedBy === req.user!.id;
    const isAssignedStaff = issue.assignments.some((a) => a.staff.userId === req.user!.id);
    const fullAccess = isAdmin || isReporter || isAssignedStaff;

    res.json({
      issue: {
        id: issue.id,
        complaintId: issue.complaintId,
        status: issue.status,
        ...(issue.spamStatus === 'QUARANTINED' && !isAdmin
          ? { displayStatus: 'Under review' }
          : {}),
        ...(isAdmin
          ? {
              spamStatus: issue.spamStatus,
              spamScore: issue.spamScore ? Number(issue.spamScore) : null,
              spamReasons: issue.spamReasons,
            }
          : {}),
        ...(isReporter && issue.spamStatus === 'CONFIRMED_SPAM' && issue.status === 'REJECTED'
          ? { canAppeal: true }
          : {}),
        priority: issue.priority,
        category: issue.category,
        locationType: issue.locationType,
        locationDescription: issue.locationDescription,
        building: issue.building,
        floor: issue.floor,
        classroom: issue.classroom,
        description: issue.description,
        resolutionNotes: issue.resolutionNotes,
        createdAt: issue.createdAt,
        resolvedAt: issue.resolvedAt,
        closedAt: issue.closedAt,
        timeline: issue.statusHistory.map((h) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          note: h.note,
          createdAt: h.createdAt,
          actorName: fullAccess ? h.actor.fullName : h.actor.role,
        })),
        // Privacy filter: omit reporter identity, staff contact, and photos for non-owners
        ...(fullAccess
          ? {
              reporter: issue.reporter,
              images: issue.images,
              assignments: issue.assignments.map((a) => ({
                id: a.id,
                assignmentStatus: a.assignmentStatus,
                deadline: a.deadline,
                staffName: a.staff.user.fullName,
                staffPhone: a.staff.user.phone,
              })),
            }
          : { limitedView: true }),
      },
    });
  } catch (err) {
    next(err);
  }
});

const listIssuesQuerySchema = z.object({
  status: z.nativeEnum(IssueStatus).optional(),
  priority: z.nativeEnum(IssuePriority).optional(),
  category: z.nativeEnum(IssueCategory).optional(),
  buildingId: z.string().uuid().optional(),
  search: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const uuidIdParamSchema = z.object({ id: z.string().uuid() });

// 5. List issues (EDF queue + role-scoped)
router.get('/issues', validateQuery(listIssuesQuerySchema), async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const issues = await listIssuesEDF({
      role: req.user!.role,
      userId: req.user!.id,
      departmentCode: req.user!.departmentCode,
      status: q.status as IssueStatus | undefined,
      priority: q.priority as IssuePriority | undefined,
      category: q.category as IssueCategory | undefined,
      buildingId: q.buildingId,
      search: q.search,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    res.json({ issues });
  } catch (err) {
    next(err);
  }
});

// 6. Report new maintenance issue (multipart up to 5 images)
router.post('/issues', uploadImagesMiddleware, async (req, res, next) => {
  let saved: ValidatedUpload[] = [];
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    await assertIssueImagesValid(
      files?.map((f) => ({ mimeType: f.mimetype, buffer: f.buffer }))
    );

    const body = req.body as Record<string, string | undefined>;
    if (!body.locationType || !body.description) {
      throw new AppError(400, 'locationType and description are required.', 'VALIDATION_ERROR');
    }
    if (!Object.values(IssueLocationType).includes(body.locationType as IssueLocationType)) {
      throw new AppError(400, 'Invalid locationType.', 'VALIDATION_ERROR');
    }
    if (body.category && !Object.values(IssueCategory).includes(body.category as IssueCategory)) {
      throw new AppError(400, 'Invalid category.', 'VALIDATION_ERROR');
    }

    saved = await validateAndSaveImages(files, 'issues');

    const issue = await createMaintenanceIssue({
      reportedBy: req.user!.id,
      locationType: body.locationType as IssueLocationType,
      buildingId: body.buildingId || undefined,
      floorId: body.floorId || undefined,
      classroomId: body.classroomId || undefined,
      locationDescription: body.locationDescription || undefined,
      classroomFacilityId: body.classroomFacilityId || undefined,
      duplicateOf: body.duplicateOf || undefined,
      category: body.category ? (body.category as IssueCategory) : undefined,
      aiPredictedCategory: body.aiPredictedCategory
        ? (body.aiPredictedCategory as IssueCategory)
        : undefined,
      aiConfidence: body.aiConfidence ? Number(body.aiConfidence) : undefined,
      aiSummary: body.aiSummary || undefined,
      isSafetyHazard: body.isSafetyHazard === 'true',
      makesRoomUnusable: body.makesRoomUnusable === 'true',
      description: body.description,
      imageUrls: saved.map((s) => s.relativeUrl),
      imageBuffers: saved.map((s) => ({ mimeType: s.mimeType, buffer: s.buffer })),
      skipImageModeration: true,
    });

    res.status(201).json({ issue });
  } catch (err) {
    if (saved.length > 0) {
      await Promise.all(saved.map((s) => fs.promises.unlink(s.diskPath).catch(() => undefined)));
    }
    next(err);
  }
});

// 7. Get single issue detail
router.get('/issues/:id', validateParams(uuidIdParamSchema), async (req, res, next) => {
  try {
    const issue = await prisma.maintenanceIssue.findUnique({
      where: { id: param(req.params.id) },
      include: {
        building: true,
        floor: true,
        classroom: true,
        reporter: { select: { id: true, fullName: true, email: true, role: true } },
        images: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: { id: true, fullName: true, role: true } } },
        },
        assignments: {
          orderBy: { createdAt: 'desc' },
          include: {
            staff: { include: { user: { select: { id: true, fullName: true, phone: true } } } },
          },
        },
      },
    });
    if (!issue) throw new AppError(404, 'Issue not found.');

    const isAdmin = isApproverRole(req.user!.role);
    const isReporter = issue.reportedBy === req.user!.id;
    const isAssignedStaff = issue.assignments.some((a) => a.staff.userId === req.user!.id);
    if (!isAdmin && !isReporter && !isAssignedStaff) {
      throw new AppError(403, 'Access denied.', 'FORBIDDEN');
    }

    res.json({ issue });
  } catch (err) {
    next(err);
  }
});

// 8. Admin Priority Override
router.patch(
  '/issues/:id/priority',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(z.object({ priority: z.nativeEnum(IssuePriority) })),
  async (req, res, next) => {
    try {
      const updated = await prisma.maintenanceIssue.update({
        where: { id: param(req.params.id) },
        data: { priority: req.body.priority },
      });
      res.json({ issue: updated });
    } catch (err) {
      next(err);
    }
  }
);

// 9. Assign / Reassign Staff
router.post(
  '/issues/:id/assign',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(
    z.object({
      staffId: z.string().uuid(),
      deadline: z.string().datetime().optional(),
      overrideWorkload: z.boolean().optional(),
      blockRoom: z.boolean().optional(),
      maintenanceUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const result = await assignStaffToIssue({
        issueId: param(req.params.id),
        staffId: req.body.staffId,
        assignedBy: req.user!.id,
        actorRole: req.user!.role,
        actorDepartmentCode: req.user!.departmentCode,
        deadline: req.body.deadline,
        overrideWorkload: req.body.overrideWorkload,
        blockRoom: req.body.blockRoom,
        maintenanceUntil: req.body.maintenanceUntil,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// 10. Update Issue Status (Assigned Staff / Admin — supports repair photo uploads)
router.patch(
  '/issues/:id/status',
  authorizeRoles('ADMIN', 'DEAN', 'HOD', 'MAINTENANCE_STAFF'),
  uploadImagesMiddleware,
  async (req, res, next) => {
    let saved: ValidatedUpload[] = [];
    try {
      const toStatus = req.body?.status as IssueStatus;
      if (!toStatus || !Object.values(IssueStatus).includes(toStatus)) {
        throw new AppError(400, 'Valid status is required.', 'VALIDATION_ERROR');
      }

      const files = req.files as Express.Multer.File[] | undefined;
      saved = await validateAndSaveImages(files, 'issues');

      const updated = await updateIssueStatus({
        issueId: param(req.params.id),
        toStatus,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        note: req.body?.note,
        resolutionNotes: req.body?.resolutionNotes,
        repairImageUrls: saved.map((s) => s.relativeUrl),
      });

      res.json({ issue: updated });
    } catch (err) {
      if (saved.length > 0) {
        await Promise.all(saved.map((s) => fs.promises.unlink(s.diskPath).catch(() => undefined)));
      }
      next(err);
    }
  }
);

// 11. Admin Close / Reject / Reopen
router.patch(
  '/issues/:id/close',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(z.object({ note: z.string().optional() })),
  async (req, res, next) => {
    try {
      const updated = await updateIssueStatus({
        issueId: param(req.params.id),
        toStatus: 'CLOSED',
        actorId: req.user!.id,
        actorRole: req.user!.role,
        note: req.body.note ?? 'Verified and closed by Admin',
      });
      res.json({ issue: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/issues/:id/reject',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(z.object({ reason: z.string().min(2) })),
  async (req, res, next) => {
    try {
      const updated = await updateIssueStatus({
        issueId: param(req.params.id),
        toStatus: 'REJECTED',
        actorId: req.user!.id,
        actorRole: req.user!.role,
        note: req.body.reason,
      });
      res.json({ issue: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/issues/:id/reopen',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(z.object({ note: z.string().max(500).optional() })),
  async (req, res, next) => {
    try {
      const updated = await reopenIssue({
        issueId: param(req.params.id),
        actorId: req.user!.id,
        actorRole: req.user!.role,
        actorDepartmentCode: req.user!.departmentCode,
        note: req.body.note,
      });
      res.json({ issue: updated });
    } catch (err) {
      next(err);
    }
  }
);

// 12. Staff Assignment Accept / Decline
router.patch('/assignments/:id/accept', authorizeRoles('MAINTENANCE_STAFF'), async (req, res, next) => {
  try {
    const assignment = await prisma.staffAssignment.findUnique({
      where: { id: param(req.params.id) },
      include: { staff: true },
    });
    if (!assignment) throw new AppError(404, 'Assignment not found.');
    if (assignment.staff.userId !== req.user!.id) {
      throw new AppError(403, 'You can only accept your own assignments.', 'FORBIDDEN');
    }

    const updated = await updateIssueStatus({
      issueId: assignment.issueId,
      toStatus: 'IN_PROGRESS',
      actorId: req.user!.id,
      actorRole: req.user!.role,
      note: 'Task accepted by maintenance staff',
    });

    res.json({ issue: updated });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/assignments/:id/decline',
  authorizeRoles('MAINTENANCE_STAFF'),
  validateBody(z.object({ reason: z.string().trim().min(1, 'Decline reason is required').max(500) })),
  async (req, res, next) => {
    try {
      const result = await declineAssignment({
        assignmentId: param(req.params.id),
        actorId: req.user!.id,
        reason: req.body.reason,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// 13. Admin Spam Review Queue & Stats
router.get('/admin/spam-queue', authorizeRoles('ADMIN'), async (_req, res, next) => {
  try {
    const result = await getSpamQueue();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/admin/spam/stats', authorizeRoles('ADMIN'), async (_req, res, next) => {
  try {
    const stats = await getSpamStats();
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/issues/:id/spam-review',
  authorizeRoles('ADMIN'),
  validateBody(
    z.object({
      verdict: z.enum(['NOT_SPAM', 'SPAM']),
      note: z.string().max(500).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const updated = await reviewSpamIssue({
        issueId: param(req.params.id),
        adminId: req.user!.id,
        verdict: req.body.verdict,
        note: req.body.note,
      });
      res.json({ issue: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/issues/:id/appeal',
  validateBody(z.object({ reason: z.string().max(500).optional() }).optional().default({})),
  async (req, res, next) => {
    try {
      const updated = await appealSpamRejection({
        issueId: param(req.params.id),
        userId: req.user!.id,
        reason: req.body?.reason,
      });
      res.json({
        issue: {
          id: updated.id,
          complaintId: updated.complaintId,
          status: updated.status,
          displayStatus: 'Under review',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

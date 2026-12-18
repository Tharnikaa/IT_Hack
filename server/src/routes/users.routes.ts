import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { IssueCategory, UserRole } from '@prisma/client';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AppError, UnprocessableError } from '../utils/errors';
import { setUserReportingBlock } from '../services/spam/spamReview.service';
import { param } from '../utils/params';

const router = Router();
router.use(authenticateJWT);

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const createUserSchema = z.object({
  fullName: z.string().min(2).max(255),
  email: z.string().email().max(255),
  password: z.string().min(8),
  role: z.nativeEnum(UserRole),
  department: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  specializations: z.array(z.nativeEnum(IssueCategory)).optional(),
  maxActiveTasks: z.number().int().min(1).max(25).optional(),
});

const updateUserSchema = z.object({
  fullName: z.string().min(2).max(255).optional(),
  department: z.string().max(120).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  isActive: z.boolean().optional(),
});

const updateRoleSchema = z.object({
  role: z.nativeEnum(UserRole),
  specializations: z.array(z.nativeEnum(IssueCategory)).optional(),
});

router.get('/users', authorizeRoles('ADMIN', 'DEAN', 'HOD'), async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where:
        req.user!.role === 'HOD' && req.user!.departmentCode
          ? { departmentCode: req.user!.departmentCode }
          : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fullName: true,
        username: true,
        regNumber: true,
        email: true,
        role: true,
        department: true,
        departmentCode: true,
        phone: true,
        isActive: true,
        createdAt: true,
        staffProfile: true,
      },
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

const DEPT_MAP: Record<string, string> = {
  AE: 'Aeronautical Engineering',
  AM: 'Automobile Engineering',
  EE: 'Electronics Engineering',
  IE: 'Instrumentation Engineering',
  PT: 'Production Technology',
  RPT: 'Rubber and Plastics Technology',
  IT: 'Information Technology',
  CT: 'Computer Technology',
  DASH: 'Applied Science and Humanities',
};

function resolveDepartment(raw: string): { code: string; name: string } {
  const cleaned = raw.trim();
  const upper = cleaned.toUpperCase();
  if (DEPT_MAP[upper]) {
    return { code: upper, name: DEPT_MAP[upper] };
  }
  const byName = Object.entries(DEPT_MAP).find(
    ([, name]) => name.toLowerCase() === cleaned.toLowerCase()
  );
  if (byName) {
    return { code: byName[0], name: byName[1] };
  }
  return { code: upper.slice(0, 20), name: cleaned };
}

router.post(
  '/users/import-students',
  authorizeRoles('ADMIN', 'DEAN'),
  excelUpload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'Excel/CSV file is required (field name: file).', 'FILE_REQUIRED');
      }

      const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        throw new AppError(400, 'Uploaded workbook contains no sheets.', 'EMPTY_WORKBOOK');
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], {
        defval: '',
      });
      if (rows.length === 0) {
        throw new AppError(400, 'Uploaded sheet has no student rows.', 'EMPTY_SHEET');
      }

      const pickField = (row: Record<string, unknown>, candidates: string[]): string => {
        for (const [k, v] of Object.entries(row)) {
          const norm = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
          if (candidates.includes(norm)) {
            return String(v ?? '').trim();
          }
        }
        return '';
      };

      const defaultPasswordHash = await bcrypt.hash('Campus@123', 10);
      let importedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      const errors: Array<{ row: number; reason: string }> = [];

      for (let idx = 0; idx < rows.length; idx++) {
        const row = rows[idx];
        const regNumber = pickField(row, ['rollnumber', 'rollno', 'regnumber', 'regno', 'registrationnumber']);
        const fullName = pickField(row, ['studentname', 'fullname', 'name']);
        const deptRaw = pickField(row, ['department', 'dept', 'departmentcode', 'deptcode']);

        if (!regNumber || !fullName) {
          skippedCount++;
          errors.push({ row: idx + 2, reason: 'Missing roll number or student name' });
          continue;
        }

        const dept = deptRaw ? resolveDepartment(deptRaw) : { code: 'IT', name: DEPT_MAP.IT };
        const email = `${regNumber.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@mitindia.edu`;

        const existing = await prisma.user.findFirst({
          where: {
            OR: [
              { regNumber: { equals: regNumber, mode: 'insensitive' } },
              { email },
            ],
          },
        });

        if (existing) {
          await prisma.user.update({
            where: { id: existing.id },
            data: {
              fullName,
              regNumber,
              department: dept.name,
              departmentCode: dept.code,
              isActive: true,
            },
          });
          updatedCount++;
        } else {
          await prisma.user.create({
            data: {
              fullName,
              regNumber,
              email,
              passwordHash: defaultPasswordHash,
              role: UserRole.STUDENT,
              department: dept.name,
              departmentCode: dept.code,
              isActive: true,
            },
          });
          importedCount++;
        }
      }

      res.json({
        importedCount,
        updatedCount,
        skippedCount,
        totalProcessed: rows.length,
        errors: errors.slice(0, 20),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/users', authorizeRoles('ADMIN'), validateBody(createUserSchema), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new AppError(409, 'Email already exists.', 'EMAIL_EXISTS');

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: req.body.fullName.trim(),
          email,
          passwordHash,
          role: req.body.role,
          department: req.body.department ?? null,
          phone: req.body.phone ?? null,
        },
      });

      if (req.body.role === 'MAINTENANCE_STAFF') {
        await tx.maintenanceStaff.create({
          data: {
            userId: user.id,
            specializations: req.body.specializations ?? [],
            maxActiveTasks: req.body.maxActiveTasks ?? 5,
            isAvailable: true,
          },
        });
      }

      return tx.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          department: true,
          phone: true,
          isActive: true,
          staffProfile: true,
        },
      });
    });

    res.status(201).json({ user: created });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:id', authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: param(req.params.id) },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        department: true,
        phone: true,
        isActive: true,
        createdAt: true,
        staffProfile: true,
      },
    });
    if (!user) throw new AppError(404, 'User not found.');
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', authorizeRoles('ADMIN'), validateBody(updateUserSchema), async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { id: param(req.params.id) },
      include: { staffProfile: true },
    });
    if (!target) throw new AppError(404, 'User not found.');

    const updated = await prisma.$transaction(async (tx) => {
      if (req.body.isActive === false && target.staffProfile) {
        const activeCount = await tx.staffAssignment.count({
          where: {
            staffId: target.staffProfile.id,
            assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] },
          },
        });
        if (activeCount > 0) {
          throw new UnprocessableError(
            'Cannot deactivate staff member with active assignments. Reassign tasks first.',
            'ACTIVE_ASSIGNMENTS_EXIST'
          );
        }
        await tx.maintenanceStaff.update({
          where: { id: target.staffProfile.id },
          data: { isAvailable: false },
        });
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          ...(req.body.fullName !== undefined ? { fullName: req.body.fullName } : {}),
          ...(req.body.department !== undefined ? { department: req.body.department } : {}),
          ...(req.body.phone !== undefined ? { phone: req.body.phone } : {}),
          ...(req.body.isActive !== undefined
            ? {
                isActive: req.body.isActive,
                ...(req.body.isActive === false ? { tokenVersion: { increment: 1 } } : {}),
              }
            : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          department: true,
          phone: true,
          isActive: true,
          staffProfile: true,
        },
      });
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/role', authorizeRoles('ADMIN'), validateBody(updateRoleSchema), async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { id: param(req.params.id) },
      include: { staffProfile: true },
    });
    if (!target) throw new AppError(404, 'User not found.');

    const updated = await prisma.$transaction(async (tx) => {
      if (target.role === 'MAINTENANCE_STAFF' && req.body.role !== 'MAINTENANCE_STAFF' && target.staffProfile) {
        const activeCount = await tx.staffAssignment.count({
          where: {
            staffId: target.staffProfile.id,
            assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] },
          },
        });
        if (activeCount > 0) {
          throw new UnprocessableError(
            'Cannot change role while staff member has active assignments. Reassign tasks first.',
            'ACTIVE_ASSIGNMENTS_EXIST'
          );
        }
      }

      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          role: req.body.role,
          tokenVersion: { increment: 1 },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      if (req.body.role === 'MAINTENANCE_STAFF' && !target.staffProfile) {
        await tx.maintenanceStaff.create({
          data: {
            userId: target.id,
            specializations: req.body.specializations ?? [],
            isAvailable: true,
            maxActiveTasks: 5,
          },
        });
      }

      return user;
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/staff', authorizeRoles('ADMIN', 'DEAN', 'HOD', 'MAINTENANCE_STAFF'), async (req, res, next) => {
  try {
    const staffList = await prisma.maintenanceStaff.findMany({
      where: req.user!.role === 'MAINTENANCE_STAFF' ? { userId: req.user!.id } : undefined,
      include: {
        user: {
          select: { id: true, fullName: true, email: true, phone: true, isActive: true },
        },
        assignments: {
          where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] } },
          select: { id: true },
        },
      },
    });

    res.json({
      staff: staffList.map((s) => ({
        id: s.id,
        userId: s.userId,
        fullName: s.user.fullName,
        email: s.user.email,
        phone: s.user.phone,
        isActiveUser: s.user.isActive,
        specializations: s.specializations,
        isAvailable: s.isAvailable,
        maxActiveTasks: s.maxActiveTasks,
        activeTasks: s.assignments.length,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/staff/suggestions', authorizeRoles('ADMIN', 'DEAN', 'HOD'), async (req, res, next) => {
  try {
    const issueId = typeof req.query.issueId === 'string' ? req.query.issueId.trim() : '';
    const parsed = z.string().uuid().safeParse(issueId);
    if (!parsed.success) {
      throw new AppError(400, 'Valid issueId query parameter (UUID) is required.', 'VALIDATION_ERROR');
    }

    const issue = await prisma.maintenanceIssue.findUnique({
      where: { id: issueId },
      select: { id: true, category: true, aiPredictedCategory: true, priority: true },
    });
    if (!issue) {
      throw new AppError(404, 'Maintenance issue not found.', 'ISSUE_NOT_FOUND');
    }

    const staffList = await prisma.maintenanceStaff.findMany({
      where: { user: { isActive: true } },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        assignments: {
          where: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] } },
          select: { id: true },
        },
      },
    });

    const suggestions = staffList
      .map((s) => {
        const activeTasks = s.assignments.length;
        const maxTasks = Math.max(1, s.maxActiveTasks);
        const specializationMatch =
          s.specializations.length === 0 ||
          s.specializations.includes(issue.category) ||
          (issue.aiPredictedCategory !== null && s.specializations.includes(issue.aiPredictedCategory))
            ? 1
            : 0;
        const workloadFactor = Math.max(0, 1 - activeTasks / maxTasks);
        const score = Number((0.6 * specializationMatch + 0.4 * workloadFactor).toFixed(4));
        const atLimit = activeTasks >= s.maxActiveTasks;
        const unavailable = !s.isAvailable;

        return {
          staffId: s.id,
          userId: s.userId,
          fullName: s.user.fullName,
          email: s.user.email,
          phone: s.user.phone,
          specializations: s.specializations,
          isAvailable: s.isAvailable,
          activeTasks,
          maxActiveTasks: s.maxActiveTasks,
          specializationMatch: specializationMatch === 1,
          score,
          atLimit,
          unavailable,
          requiresOverride: atLimit || unavailable,
        };
      })
      .sort(
        (a, b) =>
          Number(b.specializationMatch) - Number(a.specializationMatch) ||
          Number(a.requiresOverride) - Number(b.requiresOverride) ||
          b.score - a.score
      );

    res.json({ issueId: issue.id, suggestions });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/staff/:id/availability',
  authorizeRoles('ADMIN', 'DEAN', 'HOD', 'MAINTENANCE_STAFF'),
  validateBody(z.object({ isAvailable: z.boolean() })),
  async (req, res, next) => {
    try {
      const staff = await prisma.maintenanceStaff.findUnique({ where: { id: param(req.params.id) } });
      if (!staff) throw new AppError(404, 'Staff profile not found.');

      if (req.user!.role === 'MAINTENANCE_STAFF' && staff.userId !== req.user!.id) {
        throw new AppError(403, 'You can only update your own availability.', 'FORBIDDEN');
      }

      const updated = await prisma.maintenanceStaff.update({
        where: { id: staff.id },
        data: { isAvailable: req.body.isAvailable },
      });
      res.json({ staff: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/users/:id/reporting-block',
  authorizeRoles('ADMIN'),
  validateBody(
    z.object({
      blockedUntil: z.string().datetime().nullable(),
      resetStrikes: z.boolean().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const user = await setUserReportingBlock({
        userId: param(req.params.id),
        blockedUntil: req.body.blockedUntil ? new Date(req.body.blockedUntil) : null,
        resetStrikes: req.body.resetStrikes,
      });
      res.json({ user });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

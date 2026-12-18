import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { IssueCategory, UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AppError, UnprocessableError } from '../utils/errors';
import { setUserReportingBlock } from '../services/spam/spamReview.service';
import { param } from '../utils/params';

const router = Router();
router.use(authenticateJWT);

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

router.get('/users', authorizeRoles('ADMIN'), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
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
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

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

router.get('/staff', authorizeRoles('ADMIN'), async (_req, res, next) => {
  try {
    const staffList = await prisma.maintenanceStaff.findMany({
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

router.patch(
  '/staff/:id/availability',
  authorizeRoles('ADMIN', 'MAINTENANCE_STAFF'),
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

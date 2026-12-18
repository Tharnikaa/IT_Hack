import { Router } from 'express';
import { ClassroomStatus, RoomType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { uploadImagesMiddleware, validateAndSaveImages } from '../middleware/upload';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import { getClassroomSchedule, searchClassrooms } from '../services/classroom.service';
import { createNotification } from '../services/notification.service';
import { AppError, ConflictError, UnprocessableError } from '../utils/errors';
import { param } from '../utils/params';
import { dateStrToPgDate, getCampusNow, pgDateToString, pgTimeToHHmm } from '../utils/time';

const router = Router();
router.use(authenticateJWT);

const facilitySchema = z.object({
  name: z.string().min(1).max(120),
  icon: z.string().max(80).optional(),
});

const classroomSchema = z.object({
  roomCode: z.string().min(2).max(50),
  roomNumber: z.string().min(1).max(50),
  floorId: z.string().uuid(),
  seatingCapacity: z.number().int().min(1).max(2000),
  roomType: z.nativeEnum(RoomType),
  mapX: z.number().int().optional(),
  mapY: z.number().int().optional(),
  mapWidth: z.number().int().optional(),
  mapHeight: z.number().int().optional(),
});

const setFacilitiesSchema = z.object({
  facilities: z.array(
    z.object({
      facilityId: z.string().uuid(),
      quantity: z.number().int().min(1).default(1),
      isOperational: z.boolean().default(true),
    })
  ),
});

// --- Facilities ---
router.get('/facilities', async (_req, res, next) => {
  try {
    const facilities = await prisma.facility.findMany({ orderBy: { name: 'asc' } });
    res.json({ facilities });
  } catch (err) {
    next(err);
  }
});

router.post('/facilities', authorizeRoles('ADMIN'), validateBody(facilitySchema), async (req, res, next) => {
  try {
    const facility = await prisma.facility.create({ data: req.body });
    res.status(201).json({ facility });
  } catch (err) {
    next(err);
  }
});

router.put('/facilities/:id', authorizeRoles('ADMIN'), validateBody(facilitySchema.partial()), async (req, res, next) => {
  try {
    const facility = await prisma.facility.update({
      where: { id: param(req.params.id) },
      data: req.body,
    });
    res.json({ facility });
  } catch (err) {
    next(err);
  }
});

router.delete('/facilities/:id', authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const used = await prisma.classroomFacility.count({ where: { facilityId: param(req.params.id) } });
    if (used > 0) {
      throw new UnprocessableError('Cannot delete facility currently assigned to classrooms.', 'FACILITY_IN_USE');
    }
    await prisma.facility.delete({ where: { id: param(req.params.id) } });
    res.json({ message: 'Facility deleted.' });
  } catch (err) {
    next(err);
  }
});

const listClassroomsQuerySchema = z.object({
  minCapacity: z.coerce.number().int().min(1).optional(),
  buildingId: z.string().uuid().optional(),
  floorId: z.string().uuid().optional(),
  roomType: z.nativeEnum(RoomType).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid calendar date')
    .optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  facilities: z.union([z.string(), z.array(z.string())]).optional(),
  'facilities[]': z.union([z.string(), z.array(z.string())]).optional(),
  availableOnly: z.enum(['true', 'false']).optional(),
});

const uuidIdParamSchema = z.object({ id: z.string().uuid() });

// --- Classrooms ---
router.get('/classrooms', validateQuery(listClassroomsQuerySchema), async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | string[] | undefined>;
    const facilitiesRaw = q['facilities'] ?? q['facilities[]'];
    const facilities = Array.isArray(facilitiesRaw)
      ? facilitiesRaw
      : typeof facilitiesRaw === 'string' && facilitiesRaw.length > 0
      ? facilitiesRaw.split(',')
      : undefined;

    const results = await searchClassrooms({
      minCapacity: q.minCapacity ? Number(q.minCapacity) : undefined,
      buildingId: typeof q.buildingId === 'string' ? q.buildingId : undefined,
      floorId: typeof q.floorId === 'string' ? q.floorId : undefined,
      roomType: typeof q.roomType === 'string' ? (q.roomType as RoomType) : undefined,
      date: typeof q.date === 'string' ? q.date : undefined,
      startTime: typeof q.startTime === 'string' ? q.startTime : undefined,
      endTime: typeof q.endTime === 'string' ? q.endTime : undefined,
      facilities,
      availableOnly: q.availableOnly === 'true',
    });

    res.json({ classrooms: results });
  } catch (err) {
    next(err);
  }
});

router.get('/classrooms/:id', validateParams(uuidIdParamSchema), async (req, res, next) => {
  try {
    const room = await prisma.classroom.findFirst({
      where: { id: param(req.params.id), deletedAt: null },
      include: {
        floor: { include: { building: true } },
        facilities: { include: { facility: true } },
      },
    });
    if (!room) throw new AppError(404, 'Classroom not found.');
    res.json({ classroom: room });
  } catch (err) {
    next(err);
  }
});

router.get('/classrooms/:id/schedule', async (req, res, next) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const schedule = await getClassroomSchedule(param(req.params.id), date);
    res.json(schedule);
  } catch (err) {
    next(err);
  }
});

router.post('/classrooms', authorizeRoles('ADMIN'), validateBody(classroomSchema), async (req, res, next) => {
  try {
    const room = await prisma.classroom.create({
      data: {
        ...req.body,
        roomCode: req.body.roomCode.trim().toUpperCase(),
      },
    });
    res.status(201).json({ classroom: room });
  } catch (err) {
    next(err);
  }
});

router.put('/classrooms/:id', authorizeRoles('ADMIN'), validateBody(classroomSchema.partial()), async (req, res, next) => {
  try {
    const room = await prisma.classroom.update({
      where: { id: param(req.params.id) },
      data: req.body,
    });
    res.json({ classroom: room });
  } catch (err) {
    next(err);
  }
});

router.delete('/classrooms/:id', authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const upcoming = await prisma.booking.count({
      where: {
        classroomId: param(req.params.id),
        status: { in: ['CONFIRMED', 'PENDING_APPROVAL'] },
        bookingDate: { gte: dateStrToPgDate(getCampusNow().dateStr) },
      },
    });
    if (upcoming > 0) {
      throw new UnprocessableError('Cannot delete classroom with upcoming bookings.', 'HAS_DEPENDENTS');
    }
    await prisma.classroom.update({
      where: { id: param(req.params.id) },
      data: { deletedAt: new Date() },
    });
    res.json({ message: 'Classroom soft-deleted.' });
  } catch (err) {
    next(err);
  }
});

// Diff/upsert classroom facility set; rows referenced by issues are never deleted, only set non-operational
router.put(
  '/classrooms/:id/facilities',
  authorizeRoles('ADMIN'),
  validateBody(setFacilitiesSchema),
  async (req, res, next) => {
    try {
      const classroomId = param(req.params.id);
      const incoming = req.body.facilities as Array<{
        facilityId: string;
        quantity: number;
        isOperational: boolean;
      }>;

      await prisma.$transaction(async (tx) => {
        const existing = await tx.classroomFacility.findMany({
          where: { classroomId },
          include: { _count: { select: { maintenanceIssues: true } } },
        });

        const incomingIds = new Set(incoming.map((f) => f.facilityId));
        for (const row of existing) {
          if (!incomingIds.has(row.facilityId)) {
            if (row._count.maintenanceIssues > 0) {
              await tx.classroomFacility.update({
                where: { id: row.id },
                data: { isOperational: false },
              });
            } else {
              await tx.classroomFacility.delete({ where: { id: row.id } });
            }
          }
        }

        for (const item of incoming) {
          await tx.classroomFacility.upsert({
            where: { classroomId_facilityId: { classroomId, facilityId: item.facilityId } },
            update: { quantity: item.quantity, isOperational: item.isOperational },
            create: {
              classroomId,
              facilityId: item.facilityId,
              quantity: item.quantity,
              isOperational: item.isOperational,
            },
          });
        }
      });

      const updated = await prisma.classroomFacility.findMany({
        where: { classroomId },
        include: { facility: true },
      });
      res.json({ facilities: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/classrooms/:id/facilities/:facilityId',
  authorizeRoles('ADMIN'),
  validateBody(z.object({ isOperational: z.boolean() })),
  async (req, res, next) => {
    try {
      const updated = await prisma.classroomFacility.update({
        where: {
          classroomId_facilityId: {
            classroomId: param(req.params.id),
            facilityId: param(req.params.facilityId),
          },
        },
        data: { isOperational: req.body.isOperational },
      });
      res.json({ facility: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Maintenance toggle with two-step affected-bookings confirmation (confirmCancelBookings: true)
router.patch(
  '/classrooms/:id/status',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(
    z.object({
      status: z.nativeEnum(ClassroomStatus),
      maintenanceUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      confirmCancelBookings: z.boolean().optional(),
      reason: z.string().max(500).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const classroomId = param(req.params.id);
      const targetStatus: ClassroomStatus = req.body.status;

      const room = await prisma.classroom.findFirst({
        where: { id: classroomId, deletedAt: null },
      });
      if (!room) {
        throw new AppError(404, 'Classroom not found.', 'CLASSROOM_NOT_FOUND');
      }
      if (
        req.user!.role === 'HOD' &&
        (!req.user!.departmentCode || room.departmentCode !== req.user!.departmentCode)
      ) {
        throw new AppError(403, 'HODs can only manage classrooms in their own department.', 'FORBIDDEN');
      }

      if (targetStatus === 'ACTIVE') {
        const updated = await prisma.classroom.update({
          where: { id: classroomId },
          data: { status: 'ACTIVE', maintenanceSource: null, maintenanceUntil: null },
        });
        res.json({ classroom: updated });
        return;
      }

      const todayPg = dateStrToPgDate(getCampusNow().dateStr);
      const untilPg = req.body.maintenanceUntil ? dateStrToPgDate(req.body.maintenanceUntil) : undefined;

      const affected = await prisma.booking.findMany({
        where: {
          classroomId,
          status: { in: ['CONFIRMED', 'PENDING_APPROVAL'] },
          bookingDate: {
            gte: todayPg,
            ...(untilPg ? { lte: untilPg } : {}),
          },
        },
        include: { user: { select: { fullName: true, email: true } } },
        orderBy: [{ bookingDate: 'asc' }, { startTime: 'asc' }],
      });

      if (affected.length > 0 && !req.body.confirmCancelBookings) {
        throw new ConflictError(
          'Classroom has upcoming bookings. Pass confirmCancelBookings: true to cancel them and mark under maintenance.',
          {
            affectedBookings: affected.map((b) => ({
              id: b.id,
              title: b.title,
              status: b.status,
              bookingDate: pgDateToString(b.bookingDate),
              startTime: pgTimeToHHmm(b.startTime),
              endTime: pgTimeToHHmm(b.endTime),
              bookedBy: b.user.fullName,
            })),
          },
          'REQUIRES_CONFIRMATION'
        );
      }

      const cancelReason = req.body.reason?.trim() || 'Classroom marked under maintenance';

      const result = await prisma.$transaction(async (tx) => {
        if (affected.length > 0) {
          await tx.booking.updateMany({
            where: { id: { in: affected.map((b) => b.id) } },
            data: {
              status: 'CANCELLED',
              cancelledBy: req.user!.id,
              cancellationReason: cancelReason,
            },
          });

          for (const b of affected) {
            await createNotification(
              {
                userId: b.userId,
                type: 'BOOKING_CANCELLED',
                title: 'Booking Cancelled (Room Maintenance)',
                message: `Your booking "${b.title}" for ${room.roomCode} on ${pgDateToString(b.bookingDate)} (${pgTimeToHHmm(b.startTime)}–${pgTimeToHHmm(b.endTime)}) was cancelled because the room is under maintenance.`,
                referenceType: 'BOOKING',
                referenceId: b.id,
              },
              tx
            );
          }
        }

        const updated = await tx.classroom.update({
          where: { id: classroomId },
          data: {
            status: 'UNDER_MAINTENANCE',
            maintenanceSource: 'MANUAL',
            maintenanceUntil: untilPg ?? null,
          },
        });

        return updated;
      });

      res.json({ classroom: result, cancelledBookingsCount: affected.length });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/classrooms/:id/photos',
  authorizeRoles('ADMIN'),
  uploadImagesMiddleware,
  async (req, res, next) => {
    try {
      const files = req.files as Express.Multer.File[] | undefined;
      const saved = await validateAndSaveImages(files, 'classrooms');
      const room = await prisma.classroom.findUnique({ where: { id: param(req.params.id) } });
      if (!room) throw new AppError(404, 'Classroom not found.');

      const updated = await prisma.classroom.update({
        where: { id: room.id },
        data: {
          photoUrls: [...room.photoUrls, ...saved.map((s) => s.relativeUrl)],
        },
      });
      res.json({ classroom: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/classrooms/:id/photos',
  authorizeRoles('ADMIN'),
  validateBody(z.object({ photoUrl: z.string().min(1) })),
  async (req, res, next) => {
    try {
      const room = await prisma.classroom.findUnique({ where: { id: param(req.params.id) } });
      if (!room) throw new AppError(404, 'Classroom not found.');

      const updated = await prisma.classroom.update({
        where: { id: room.id },
        data: {
          photoUrls: room.photoUrls.filter((u) => u !== req.body.photoUrl),
        },
      });
      res.json({ classroom: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

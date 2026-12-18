import { Router } from 'express';
import { BookingStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticateJWT, authorizeRoles, isApproverRole, isCampusAdmin } from '../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import {
  approveBooking,
  cancelBooking,
  checkAvailability,
  createBooking,
  formatBooking,
  rejectBooking,
} from '../services/booking.service';
import { AppError } from '../utils/errors';
import { param } from '../utils/params';
import { dateStrToPgDate } from '../utils/time';

const router = Router();
router.use(authenticateJWT);

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const validDateStr = z
  .string()
  .regex(dateRegex, 'date must be YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid calendar date');

const listBookingsQuerySchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  classroomId: z.string().uuid().optional(),
  date: validDateStr.optional(),
});

const uuidIdParamSchema = z.object({ id: z.string().uuid() });

const createBookingSchema = z.object({
  classroomId: z.string().uuid(),
  title: z.string().min(2).max(255),
  purpose: z.string().max(1000).optional(),
  expectedAttendees: z.number().int().min(1).optional(),
  bookingDate: z.string().regex(dateRegex, 'bookingDate must be YYYY-MM-DD'),
  startTime: z.string().regex(hhmmRegex, 'startTime must be HH:mm'),
  endTime: z.string().regex(hhmmRegex, 'endTime must be HH:mm'),
});

const checkAvailSchema = z.object({
  classroomId: z.string().uuid(),
  bookingDate: z.string().regex(dateRegex),
  startTime: z.string().regex(hhmmRegex),
  endTime: z.string().regex(hhmmRegex),
});

router.get('/', validateQuery(listBookingsQuerySchema), async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const isAdmin = isCampusAdmin(req.user!.role);
    const isHod = req.user!.role === 'HOD';

    const bookings = await prisma.booking.findMany({
      where: {
        ...(!isAdmin && !isHod ? { userId: req.user!.id } : {}),
        ...(isHod
          ? {
              OR: [
                { userId: req.user!.id },
                ...(req.user!.departmentCode
                  ? [{ classroom: { departmentCode: req.user!.departmentCode } }]
                  : []),
              ],
            }
          : {}),
        ...(q.status ? { status: q.status as BookingStatus } : {}),
        ...(q.classroomId ? { classroomId: q.classroomId } : {}),
        ...(q.date ? { bookingDate: dateStrToPgDate(q.date) } : {}),
      },
      include: {
        classroom: { select: { roomCode: true, roomNumber: true, seatingCapacity: true } },
        user: { select: { fullName: true, email: true, role: true, department: true } },
      },
      orderBy: [{ bookingDate: 'desc' }, { startTime: 'asc' }],
      take: 100,
    });

    res.json({ bookings: bookings.map(formatBooking) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateParams(uuidIdParamSchema), async (req, res, next) => {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: param(req.params.id) },
      include: {
        classroom: { select: { roomCode: true, roomNumber: true, seatingCapacity: true } },
        user: { select: { fullName: true, email: true, role: true, department: true } },
      },
    });
    if (!booking) throw new AppError(404, 'Booking not found.');

    if (
      !isApproverRole(req.user!.role) &&
      booking.userId !== req.user!.id
    ) {
      throw new AppError(403, 'Access denied.', 'FORBIDDEN');
    }

    res.json({ booking: formatBooking(booking) });
  } catch (err) {
    next(err);
  }
});

router.post('/check-availability', validateBody(checkAvailSchema), async (req, res, next) => {
  try {
    const result = await checkAvailability(req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authorizeRoles('ADMIN', 'DEAN', 'HOD', 'FACULTY', 'STUDENT'),
  validateBody(createBookingSchema),
  async (req, res, next) => {
    try {
      const idempotencyKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim()
          : undefined;

      const result = await createBooking({
        ...req.body,
        userId: req.user!.id,
        userRole: req.user!.role,
        idempotencyKey,
      });

      res.status(result.idempotentReplay ? 200 : 201).json({ booking: result.booking });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/approve',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  async (req, res, next) => {
    try {
      const booking = await approveBooking({
        bookingId: param(req.params.id),
        actorId: req.user!.id,
        actorRole: req.user!.role,
        actorDepartmentCode: req.user!.departmentCode,
      });
      res.json({ booking });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/reject',
  authorizeRoles('ADMIN', 'DEAN', 'HOD'),
  validateBody(z.object({ reason: z.string().trim().min(1, 'Rejection reason is required').max(500) })),
  async (req, res, next) => {
    try {
      const booking = await rejectBooking({
        bookingId: param(req.params.id),
        actorId: req.user!.id,
        actorRole: req.user!.role,
        actorDepartmentCode: req.user!.departmentCode,
        reason: req.body.reason,
      });
      res.json({ booking });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/cancel',
  authorizeRoles('ADMIN', 'DEAN', 'HOD', 'FACULTY', 'STUDENT'),
  validateBody(z.object({ reason: z.string().max(500).optional() })),
  async (req, res, next) => {
    try {
      const booking = await cancelBooking({
        bookingId: param(req.params.id),
        actorId: req.user!.id,
        actorRole: req.user!.role,
        reason: req.body.reason,
      });
      res.json({ booking });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

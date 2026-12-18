import { Router } from 'express';
import { BookingStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/db';
import { SPAM } from '../config/spam';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  cancelBooking,
  checkAvailability,
  createBooking,
  formatBooking,
} from '../services/booking.service';
import { AppError } from '../utils/errors';
import { param } from '../utils/params';
import { dateStrToPgDate } from '../utils/time';

const router = Router();
router.use(authenticateJWT);

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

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

router.get('/', async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const isAdmin = req.user!.role === 'ADMIN';

    const bookings = await prisma.booking.findMany({
      where: {
        ...(!isAdmin ? { userId: req.user!.id } : {}),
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

    const formatted = bookings.map(formatBooking);

    if (isAdmin) {
      const pending = formatted.filter((b) => b.status === 'PENDING_APPROVAL');
      const hoardingIds = new Set<string>();
      for (const b of pending) {
        const overlappingRooms = new Set(
          pending
            .filter(
              (other) =>
                other.userId === b.userId &&
                other.bookingDate === b.bookingDate &&
                other.startTime < b.endTime &&
                other.endTime > b.startTime
            )
            .map((other) => other.classroomId)
        );
        if (overlappingRooms.size >= SPAM.booking.hoardingThreshold) {
          hoardingIds.add(b.id);
        }
      }
      res.json({
        bookings: formatted.map((b) =>
          hoardingIds.has(b.id) ? { ...b, hoardingFlag: true } : b
        ),
      });
      return;
    }

    res.json({ bookings: formatted });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: param(req.params.id) },
      include: {
        classroom: { select: { roomCode: true, roomNumber: true, seatingCapacity: true } },
        user: { select: { fullName: true, email: true, role: true, department: true } },
      },
    });
    if (!booking) throw new AppError(404, 'Booking not found.');

    if (req.user!.role !== 'ADMIN' && booking.userId !== req.user!.id) {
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
  authorizeRoles('ADMIN', 'FACULTY', 'STUDENT'),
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
  '/:id/cancel',
  authorizeRoles('ADMIN', 'FACULTY', 'STUDENT'),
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

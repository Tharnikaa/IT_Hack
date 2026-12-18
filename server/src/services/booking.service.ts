import { BookingStatus, UserRole } from '@prisma/client';
import { ALGO } from '../config/algorithms';
import { prisma, withRetry } from '../config/db';
import { SPAM } from '../config/spam';
import { AppError, ConflictError, UnprocessableError } from '../utils/errors';
import {
  dateStrToPgDate,
  getCampusNow,
  hhmmToPgTime,
  isDateWithinAdvanceWindow,
  minutesToTime,
  pgDateToString,
  pgTimeToHHmm,
  pgTimeToMinutes,
  timeToMinutes,
} from '../utils/time';
import { findFreeSlots, nearestSlots } from './availability.service';
import { searchClassrooms } from './classroom.service';
import { createNotification, notifyAdmins } from './notification.service';

export interface CreateBookingInput {
  classroomId: string;
  userId: string;
  userRole: UserRole;
  title: string;
  purpose?: string;
  expectedAttendees?: number;
  bookingDate: string; // YYYY-MM-DD
  startTime: string;   // HH:mm
  endTime: string;     // HH:mm
  idempotencyKey?: string;
}

export function validateBookingRules(input: {
  bookingDate: string;
  startTime: string;
  endTime: string;
  userRole: UserRole;
  expectedAttendees?: number;
  seatingCapacity?: number;
}) {
  const startMin = timeToMinutes(input.startTime);
  const endMin = timeToMinutes(input.endTime);
  const openMin = timeToMinutes(ALGO.booking.openTime);
  const closeMin = timeToMinutes(ALGO.booking.closeTime);
  const campusNow = getCampusNow();

  if (endMin <= startMin) {
    throw new AppError(400, 'End time must be after start time.', 'INVALID_TIME_RANGE');
  }

  if (startMin % ALGO.booking.gridMinutes !== 0 || endMin % ALGO.booking.gridMinutes !== 0) {
    throw new AppError(
      400,
      `Start and end times must align to a ${ALGO.booking.gridMinutes}-minute grid.`,
      'INVALID_TIME_GRID'
    );
  }

  const durationMin = endMin - startMin;
  if (durationMin < ALGO.booking.minMinutes) {
    throw new AppError(
      400,
      `Minimum booking duration is ${ALGO.booking.minMinutes} minutes.`,
      'DURATION_TOO_SHORT'
    );
  }

  if (input.userRole !== 'ADMIN' && durationMin > ALGO.booking.maxHours * 60) {
    throw new AppError(
      400,
      `Maximum booking duration is ${ALGO.booking.maxHours} hours.`,
      'DURATION_TOO_LONG'
    );
  }

  if (startMin < openMin || endMin > closeMin) {
    throw new AppError(
      400,
      `Bookings must be within operating hours (${ALGO.booking.openTime}–${ALGO.booking.closeTime}).`,
      'OUTSIDE_OPERATING_HOURS'
    );
  }

  if (!isDateWithinAdvanceWindow(input.bookingDate, ALGO.booking.maxAdvanceDays)) {
    throw new AppError(
      400,
      `Booking date must be between today and ${ALGO.booking.maxAdvanceDays} days in advance.`,
      'INVALID_BOOKING_DATE'
    );
  }

  if (input.bookingDate === campusNow.dateStr && startMin < campusNow.minutesSinceMidnight) {
    throw new AppError(400, 'Cannot book a time slot in the past.', 'PAST_TIME_SLOT');
  }

  if (
    typeof input.expectedAttendees === 'number' &&
    typeof input.seatingCapacity === 'number' &&
    input.expectedAttendees > input.seatingCapacity
  ) {
    throw new AppError(
      400,
      `Expected attendees (${input.expectedAttendees}) exceeds room capacity (${input.seatingCapacity}).`,
      'EXCEEDS_CAPACITY'
    );
  }
}

async function computeAlternatives(
  classroomId: string,
  bookingDate: string,
  startTime: string,
  endTime: string,
  expectedAttendees?: number
) {
  const pgDate = dateStrToPgDate(bookingDate);
  const reqStart = timeToMinutes(startTime);
  const reqEnd = timeToMinutes(endTime);
  const duration = reqEnd - reqStart;

  const [sameRoomBookings, targetRoom] = await Promise.all([
    prisma.booking.findMany({
      where: { classroomId, bookingDate: pgDate, status: 'CONFIRMED' },
      select: { startTime: true, endTime: true },
      orderBy: { startTime: 'asc' },
    }),
    prisma.classroom.findUnique({
      where: { id: classroomId },
      include: { floor: true },
    }),
  ]);

  const gaps = findFreeSlots(
    sameRoomBookings.map((b) => ({
      start: pgTimeToMinutes(b.startTime),
      end: pgTimeToMinutes(b.endTime),
    }))
  );

  const sameRoom = nearestSlots(gaps, reqStart, duration, 3).map((s) => ({
    startTime: minutesToTime(s.start),
    endTime: minutesToTime(s.end),
  }));

  const otherRooms = await searchClassrooms({
    minCapacity: expectedAttendees ?? 1,
    date: bookingDate,
    startTime,
    endTime,
    availableOnly: true,
    preferredBuildingId: targetRoom?.floor.buildingId,
    preferredFloorNumber: targetRoom?.floor.floorNumber,
  });

  return {
    sameRoom,
    otherRooms: otherRooms.filter((r) => r.id !== classroomId).slice(0, 3),
  };
}

export async function createBooking(input: CreateBookingInput) {
  // Check idempotency key first
  if (input.idempotencyKey) {
    const existing = await prisma.booking.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: input.userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: { classroom: true },
    });
    if (existing) {
      return { booking: formatBooking(existing), idempotentReplay: true };
    }
  }

  validateBookingRules(input);

  if (SPAM.mode !== 'OFF' && input.userRole === 'STUDENT') {
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
    const [pendingCount, dailyCount] = await Promise.all([
      prisma.booking.count({
        where: { userId: input.userId, status: 'PENDING_APPROVAL' },
      }),
      prisma.booking.count({
        where: { userId: input.userId, createdAt: { gt: dayAgo } },
      }),
    ]);

    if (pendingCount >= SPAM.booking.maxPending) {
      throw new AppError(
        429,
        `You already have ${SPAM.booking.maxPending} pending booking requests. Please wait for approval before submitting more.`,
        'BOOKING_PENDING_LIMIT'
      );
    }

    if (dailyCount >= SPAM.booking.maxPerDay) {
      throw new AppError(
        429,
        `Daily booking request limit (${SPAM.booking.maxPerDay}/24h) reached.`,
        'BOOKING_DAILY_LIMIT',
        { retryAfterSeconds: 3600 }
      );
    }
  }

  const pgDate = dateStrToPgDate(input.bookingDate);
  const pgStart = hhmmToPgTime(input.startTime);
  const pgEnd = hhmmToPgTime(input.endTime);

  const targetStatus: BookingStatus =
    input.userRole === 'STUDENT' ? 'PENDING_APPROVAL' : 'CONFIRMED';

  try {
    const created = await withRetry(
      () =>
        prisma.$transaction(
          async (tx) => {
            // 1. Acquire row-level lock on classroom
            const locked = await tx.$queryRaw<
              Array<{ id: string; status: string; seating_capacity: number; deleted_at: Date | null; room_code: string }>
            >`
              SELECT id, status, seating_capacity, deleted_at, room_code
              FROM classrooms
              WHERE id = ${input.classroomId}::uuid
              FOR UPDATE
            `;

            const room = locked[0];
            if (!room || room.deleted_at) {
              throw new AppError(404, 'Classroom not found.', 'CLASSROOM_NOT_FOUND');
            }
            if (room.status === 'UNDER_MAINTENANCE') {
              throw new UnprocessableError('Classroom is currently under maintenance.', 'ROOM_UNDER_MAINTENANCE');
            }
            if (typeof input.expectedAttendees === 'number' && input.expectedAttendees > room.seating_capacity) {
              throw new AppError(
                400,
                `Expected attendees (${input.expectedAttendees}) exceeds room capacity (${room.seating_capacity}).`,
                'EXCEEDS_CAPACITY'
              );
            }

            // 2. Overlap check against CONFIRMED bookings [start, end)
            const overlaps = await tx.$queryRaw<
              Array<{ id: string; title: string; start_time: Date; end_time: Date }>
            >`
              SELECT id, title, start_time, end_time
              FROM bookings
              WHERE classroom_id = ${input.classroomId}::uuid
                AND booking_date = ${pgDate}::date
                AND status = 'CONFIRMED'
                AND start_time < ${pgEnd}::time
                AND end_time > ${pgStart}::time
              LIMIT 1
            `;

            if (overlaps.length > 0) {
              const clash = overlaps[0];
              throw new ConflictError(
                `Room ${room.room_code} is already booked from ${pgTimeToHHmm(clash.start_time)} to ${pgTimeToHHmm(clash.end_time)}.`,
                {
                  conflictingWindow: {
                    id: clash.id,
                    title: clash.title,
                    startTime: pgTimeToHHmm(clash.start_time),
                    endTime: pgTimeToHHmm(clash.end_time),
                  },
                },
                'BOOKING_CONFLICT'
              );
            }

            // 3. Insert booking
            const booking = await tx.booking.create({
              data: {
                classroomId: input.classroomId,
                userId: input.userId,
                title: input.title,
                purpose: input.purpose ?? null,
                expectedAttendees: input.expectedAttendees ?? null,
                bookingDate: pgDate,
                startTime: pgStart,
                endTime: pgEnd,
                status: targetStatus,
                idempotencyKey: input.idempotencyKey ?? null,
              },
              include: { classroom: true },
            });

            if (targetStatus === 'PENDING_APPROVAL') {
              await notifyAdmins(
                {
                  type: 'BOOKING_REQUESTED',
                  title: 'New Booking Request',
                  message: `Student requested ${room.room_code} on ${input.bookingDate} (${input.startTime}–${input.endTime}).`,
                  referenceType: 'BOOKING',
                  referenceId: booking.id,
                },
                tx
              );
            } else {
              await createNotification(
                {
                  userId: input.userId,
                  type: 'BOOKING_CONFIRMED',
                  title: 'Booking Confirmed',
                  message: `Your booking for ${room.room_code} on ${input.bookingDate} (${input.startTime}–${input.endTime}) is confirmed.`,
                  referenceType: 'BOOKING',
                  referenceId: booking.id,
                },
                tx
              );
            }

            return booking;
          },
          { maxWait: 5000, timeout: 10000 }
        ),
      ALGO.booking.retries
    );

    return { booking: formatBooking(created), idempotentReplay: false };
  } catch (err: unknown) {
    const e = err as { code?: string; meta?: { code?: string } };
    const pgCode = e?.meta?.code ?? e?.code;
    if (err instanceof ConflictError || pgCode === '23P01') {
      const alternatives = await computeAlternatives(
        input.classroomId,
        input.bookingDate,
        input.startTime,
        input.endTime,
        input.expectedAttendees
      );
      const baseDetails = err instanceof ConflictError && typeof err.details === 'object' && err.details
        ? (err.details as Record<string, unknown>)
        : {};
      throw new ConflictError(
        err instanceof Error ? err.message : 'Booking conflicts with an existing confirmed booking.',
        { ...baseDetails, alternatives },
        'BOOKING_CONFLICT'
      );
    }
    throw err;
  }
}

export async function checkAvailability(params: {
  classroomId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
}) {
  const pgDate = dateStrToPgDate(params.bookingDate);
  const pgStart = hhmmToPgTime(params.startTime);
  const pgEnd = hhmmToPgTime(params.endTime);

  const classroom = await prisma.classroom.findFirst({
    where: { id: params.classroomId, deletedAt: null },
  });
  if (!classroom) {
    throw new AppError(404, 'Classroom not found.', 'CLASSROOM_NOT_FOUND');
  }
  if (classroom.status === 'UNDER_MAINTENANCE') {
    return { available: false, reason: 'UNDER_MAINTENANCE', conflictingBooking: null };
  }

  const clash = await prisma.$queryRaw<
    Array<{ id: string; title: string; start_time: Date; end_time: Date }>
  >`
    SELECT id, title, start_time, end_time
    FROM bookings
    WHERE classroom_id = ${params.classroomId}::uuid
      AND booking_date = ${pgDate}::date
      AND status = 'CONFIRMED'
      AND start_time < ${pgEnd}::time
      AND end_time > ${pgStart}::time
    LIMIT 1
  `;

  if (clash.length > 0) {
    const c = clash[0];
    return {
      available: false,
      reason: 'BOOKING_CONFLICT',
      conflictingBooking: {
        id: c.id,
        title: c.title,
        startTime: pgTimeToHHmm(c.start_time),
        endTime: pgTimeToHHmm(c.end_time),
      },
      alternatives: await computeAlternatives(
        params.classroomId,
        params.bookingDate,
        params.startTime,
        params.endTime
      ),
    };
  }

  return { available: true, conflictingBooking: null };
}

export async function cancelBooking(params: {
  bookingId: string;
  actorId: string;
  actorRole: UserRole;
  reason?: string;
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: { classroom: true },
  });
  if (!booking) {
    throw new AppError(404, 'Booking not found.', 'BOOKING_NOT_FOUND');
  }

  if (params.actorRole !== 'ADMIN' && booking.userId !== params.actorId) {
    throw new AppError(403, 'You can only cancel your own bookings.', 'FORBIDDEN');
  }

  if (params.actorRole === 'ADMIN' && !params.reason?.trim()) {
    throw new AppError(400, 'Cancellation reason is required for Admin cancellations.', 'REASON_REQUIRED');
  }

  if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED' || booking.status === 'REJECTED') {
    throw new UnprocessableError(`Cannot cancel a booking in ${booking.status} status.`, 'INVALID_BOOKING_STATE');
  }

  if (params.actorRole !== 'ADMIN') {
    const campusNow = getCampusNow();
    const bookingDateStr = pgDateToString(booking.bookingDate);
    const startMin = pgTimeToMinutes(booking.startTime);
    if (
      bookingDateStr < campusNow.dateStr ||
      (bookingDateStr === campusNow.dateStr && startMin <= campusNow.minutesSinceMidnight)
    ) {
      throw new UnprocessableError('Cannot cancel a booking after its start time.', 'BOOKING_ALREADY_STARTED');
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: 'CANCELLED',
        cancelledBy: params.actorId,
        cancellationReason: params.reason ?? 'Cancelled by requester',
      },
      include: { classroom: true },
    });

    if (booking.userId !== params.actorId) {
      await createNotification(
        {
          userId: booking.userId,
          type: 'BOOKING_CANCELLED',
          title: 'Booking Cancelled by Admin',
          message: `Your booking for ${booking.classroom.roomCode} was cancelled. Reason: ${params.reason}`,
          referenceType: 'BOOKING',
          referenceId: booking.id,
        },
        tx
      );
    } else if (SPAM.mode !== 'OFF') {
      const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
      const cancelCount = await tx.booking.count({
        where: {
          userId: booking.userId,
          status: 'CANCELLED',
          updatedAt: { gt: dayAgo },
        },
      });
      if (cancelCount >= SPAM.booking.cancelChurn) {
        await notifyAdmins(
          {
            type: 'BOOKING_CANCELLED',
            title: 'High Booking Cancellation Activity',
            message: `User has cancelled ${cancelCount} bookings in the last 24 hours.`,
            referenceType: 'BOOKING',
            referenceId: booking.id,
          },
          tx
        );
      }
    }

    return res;
  });

  return formatBooking(updated);
}

export function formatBooking(b: {
  id: string;
  classroomId: string;
  userId: string;
  title: string;
  purpose: string | null;
  expectedAttendees: number | null;
  bookingDate: Date;
  startTime: Date;
  endTime: Date;
  status: BookingStatus;
  cancellationReason: string | null;
  rejectionReason: string | null;
  createdAt: Date;
  classroom?: { roomCode: string; roomNumber: string; seatingCapacity: number };
  user?: { fullName: string; email: string; role: UserRole; department: string | null };
}) {
  return {
    id: b.id,
    classroomId: b.classroomId,
    roomCode: b.classroom?.roomCode,
    roomNumber: b.classroom?.roomNumber,
    seatingCapacity: b.classroom?.seatingCapacity,
    userId: b.userId,
    userName: b.user?.fullName,
    userEmail: b.user?.email,
    userRole: b.user?.role,
    department: b.user?.department,
    title: b.title,
    purpose: b.purpose,
    expectedAttendees: b.expectedAttendees,
    bookingDate: pgDateToString(b.bookingDate),
    startTime: pgTimeToHHmm(b.startTime),
    endTime: pgTimeToHHmm(b.endTime),
    status: b.status,
    cancellationReason: b.cancellationReason,
    rejectionReason: b.rejectionReason,
    createdAt: b.createdAt.toISOString(),
  };
}

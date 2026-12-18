import { ClassroomStatus } from '@prisma/client';
import { ALGO } from '../config/algorithms';
import { env } from '../config/env';
import { getCampusNow, minutesToTime, pgTimeToMinutes, timeToMinutes } from '../utils/time';

export type ComputedRoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'UNDER_MAINTENANCE';

export interface TimeSlot {
  start: number; // minutes since 00:00
  end: number;
}

export interface SimpleBookingInterval {
  id: string;
  title: string;
  startTime: Date; // PG TIME mapped to Date
  endTime: Date;
  userName?: string;
}

export interface RoomAvailabilityResult {
  computedStatus: ComputedRoomStatus;
  activeBooking: { id: string; title: string; startTime: string; endTime: string; bookedBy?: string } | null;
  nextBooking: { id: string; title: string; startTime: string; endTime: string } | null;
}

export const slotsOverlap = (a: TimeSlot, b: TimeSlot): boolean => a.start < b.end && a.end > b.start;

/**
 * Computes room availability following plan.md §3 rules:
 * - Live mode (no slot given):
 *   1. UNDER_MAINTENANCE always wins
 *   2. OCCUPIED if a CONFIRMED booking covers current campus time [start, end)
 *   3. RESERVED if a CONFIRMED booking starts later today within RESERVED_LOOKAHEAD_MINUTES
 *   4. AVAILABLE otherwise (still reports nextBooking if later today)
 * - Slot-preview mode (date + startTime + endTime given):
 *   1. UNDER_MAINTENANCE always wins
 *   2. RESERVED if any CONFIRMED booking overlaps [reqStart, reqEnd)
 *   3. AVAILABLE otherwise (NEVER returns OCCUPIED)
 */
export function computeRoomAvailability(
  classroomStatus: ClassroomStatus,
  confirmedBookingsForDate: SimpleBookingInterval[],
  options?: {
    slot?: { startTime: string; endTime: string };
    isDayPreview?: boolean;
    now?: Date;
    lookaheadMinutes?: number;
  }
): RoomAvailabilityResult {
  if (classroomStatus === 'UNDER_MAINTENANCE') {
    return { computedStatus: 'UNDER_MAINTENANCE', activeBooking: null, nextBooking: null };
  }

  const intervals = confirmedBookingsForDate
    .map((b) => ({
      id: b.id,
      title: b.title,
      userName: b.userName,
      start: pgTimeToMinutes(b.startTime),
      end: pgTimeToMinutes(b.endTime),
    }))
    .sort((a, b) => a.start - b.start);

  // Slot-preview mode
  if (options?.slot) {
    const req: TimeSlot = {
      start: timeToMinutes(options.slot.startTime),
      end: timeToMinutes(options.slot.endTime),
    };
    const overlapping = intervals.find((b) => slotsOverlap(b, req));
    const next = intervals.find((b) => b.start >= req.end) ?? null;

    return {
      computedStatus: overlapping ? 'RESERVED' : 'AVAILABLE',
      activeBooking: overlapping
        ? {
            id: overlapping.id,
            title: overlapping.title,
            startTime: minutesToTime(overlapping.start),
            endTime: minutesToTime(overlapping.end),
            bookedBy: overlapping.userName,
          }
        : null,
      nextBooking: next
        ? {
            id: next.id,
            title: next.title,
            startTime: minutesToTime(next.start),
            endTime: minutesToTime(next.end),
          }
        : null,
    };
  }

  // Day-preview mode (non-today date without slot times): never use today's clock
  if (options?.isDayPreview) {
    const first = intervals[0] ?? null;
    return {
      computedStatus: intervals.length > 0 ? 'RESERVED' : 'AVAILABLE',
      activeBooking: null,
      nextBooking: first
        ? {
            id: first.id,
            title: first.title,
            startTime: minutesToTime(first.start),
            endTime: minutesToTime(first.end),
          }
        : null,
    };
  }

  // Live mode
  const nowMinutes = getCampusNow(options?.now).minutesSinceMidnight;
  const lookahead = options?.lookaheadMinutes ?? env.reservedLookaheadMinutes;

  const active = intervals.find((b) => b.start <= nowMinutes && nowMinutes < b.end) ?? null;
  const next = intervals.find((b) => b.start > nowMinutes) ?? null;

  if (active) {
    return {
      computedStatus: 'OCCUPIED',
      activeBooking: {
        id: active.id,
        title: active.title,
        startTime: minutesToTime(active.start),
        endTime: minutesToTime(active.end),
        bookedBy: active.userName,
      },
      nextBooking: next
        ? {
            id: next.id,
            title: next.title,
            startTime: minutesToTime(next.start),
            endTime: minutesToTime(next.end),
          }
        : null,
    };
  }

  if (next && next.start - nowMinutes <= lookahead) {
    return {
      computedStatus: 'RESERVED',
      activeBooking: null,
      nextBooking: {
        id: next.id,
        title: next.title,
        startTime: minutesToTime(next.start),
        endTime: minutesToTime(next.end),
      },
    };
  }

  return {
    computedStatus: 'AVAILABLE',
    activeBooking: null,
    nextBooking: next
      ? {
          id: next.id,
          title: next.title,
          startTime: minutesToTime(next.start),
          endTime: minutesToTime(next.end),
        }
      : null,
  };
}

const GRID = ALGO.booking.gridMinutes;
const snapUp = (m: number) => Math.ceil(m / GRID) * GRID;
const snapDown = (m: number) => Math.floor(m / GRID) * GRID;

/**
 * Free-slot finder (algo.md §3): clips gaps to operating hours, snaps to 15-min grid, drops <30m.
 */
export function findFreeSlots(
  bookings: TimeSlot[],
  open = timeToMinutes(ALGO.booking.openTime),
  close = timeToMinutes(ALGO.booking.closeTime),
  minLen = ALGO.booking.minMinutes
): TimeSlot[] {
  const sorted = [...bookings].sort((a, b) => a.start - b.start);
  const gaps: TimeSlot[] = [];

  const push = (from: number, to: number) => {
    const s = snapUp(Math.max(from, open));
    const e = snapDown(Math.min(to, close));
    if (e - s >= minLen) gaps.push({ start: s, end: e });
  };

  let cursor = open;
  for (const b of sorted) {
    if (b.start > cursor) push(cursor, b.start);
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < close) push(cursor, close);

  return gaps;
}

/**
 * Picks up to `limit` nearest slots of `duration` minutes from available gaps.
 */
export function nearestSlots(gaps: TimeSlot[], reqStart: number, duration: number, limit = 3): TimeSlot[] {
  return gaps
    .filter((g) => g.end - g.start >= duration)
    .map((g) => {
      const start = Math.min(Math.max(reqStart, g.start), g.end - duration);
      return { start, end: start + duration };
    })
    .sort((a, b) => Math.abs(a.start - reqStart) - Math.abs(b.start - reqStart))
    .slice(0, limit);
}

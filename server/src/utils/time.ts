import { formatInTimeZone, toZonedTime } from 'date-fns-tz';
import { addDays, differenceInCalendarDays } from 'date-fns';
import { env } from '../config/env';

/**
 * Returns the current date/time in the configured campus timezone.
 */
export function getCampusNow(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  minutesSinceMidnight: number;
  year: number;
  zoned: Date;
} {
  const tz = env.campusTimezone;
  const zoned = toZonedTime(now, tz);
  const dateStr = formatInTimeZone(now, tz, 'yyyy-MM-dd');
  const timeStr = formatInTimeZone(now, tz, 'HH:mm');
  const [h, m] = timeStr.split(':').map(Number);
  return {
    dateStr,
    timeStr,
    minutesSinceMidnight: h * 60 + m,
    year: Number(formatInTimeZone(now, tz, 'yyyy')),
    zoned,
  };
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':').map(Number);
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function pgTimeToHHmm(d: Date): string {
  // Prisma maps PostgreSQL TIME(0) to Date at 1970-01-01T<HH>:<mm>:<ss>.000Z
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function pgTimeToMinutes(d: Date): number {
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function pgDateToString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function hhmmToPgTime(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(1970, 0, 1, h, m, 0));
}

export function dateStrToPgDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function isDateWithinAdvanceWindow(dateStr: string, maxDays: number, now: Date = new Date()): boolean {
  const campus = getCampusNow(now);
  const target = new Date(`${dateStr}T00:00:00.000Z`);
  const today = new Date(`${campus.dateStr}T00:00:00.000Z`);
  const diff = differenceInCalendarDays(target, today);
  return diff >= 0 && diff <= maxDays;
}

export function campusTodayPlusDays(days: number, now: Date = new Date()): string {
  const campus = getCampusNow(now);
  const base = new Date(`${campus.dateStr}T00:00:00.000Z`);
  return addDays(base, days).toISOString().slice(0, 10);
}

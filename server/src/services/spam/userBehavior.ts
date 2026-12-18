import { UserRole } from '@prisma/client';
import { prisma } from '../../config/db';
import { SPAM } from '../../config/spam';
import { AppError, UnprocessableError } from '../../utils/errors';
import { isMeaninglessText } from './contentFeatures';
import { clamp } from './textNormalizer';

export interface UserReportContext {
  role: UserRole;
  spamStrikes: number;
}

/**
 * Stage 1 Hard Rules:
 * 1. Blocked account -> 403 REPORTING_BLOCKED
 * 2. Minimum length & token count -> 422 REPORT_TOO_SHORT
 * 3. Sliding-window hourly/daily rate limit -> 429 REPORT_RATE_LIMITED (with Retry-After)
 */
export async function assertUserCanReport(
  userId: string,
  normalizedText: string,
  tokens: string[],
  rawDescription?: string,
  locationDescription?: string
): Promise<UserReportContext> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, reportingBlockedUntil: true, spamStrikes: true },
  });

  if (!user) {
    throw new AppError(404, 'Reporter account not found.', 'USER_NOT_FOUND');
  }

  const now = new Date();
  if (user.reportingBlockedUntil && user.reportingBlockedUntil > now) {
    const unblockDate = user.reportingBlockedUntil.toISOString().slice(0, 10);
    throw new AppError(
      403,
      `Reporting is blocked until ${unblockDate}. Please contact the maintenance office.`,
      'REPORTING_BLOCKED',
      { unblockAt: user.reportingBlockedUntil.toISOString() }
    );
  }

  if (normalizedText.length < SPAM.minLength || tokens.length < SPAM.minTokens) {
    throw new UnprocessableError(
      `Description must be at least ${SPAM.minLength} characters and ${SPAM.minTokens} words.`,
      'REPORT_TOO_SHORT',
      { minLength: SPAM.minLength, minTokens: SPAM.minTokens }
    );
  }

  if (isMeaninglessText(rawDescription ?? normalizedText)) {
    throw new UnprocessableError(
      'Please enter meaningful words describing the problem.',
      'REPORT_MEANINGLESS'
    );
  }

  if (
    locationDescription &&
    locationDescription.trim() &&
    isMeaninglessText(locationDescription, { allowShortCode: true })
  ) {
    throw new UnprocessableError(
      'Please enter meaningful words for the specific location spot.',
      'REPORT_MEANINGLESS'
    );
  }

  const limit = SPAM.limits[user.role];
  if (limit) {
    const rows = await prisma.$queryRaw<
      Array<{
        last_hour: bigint;
        last_day: bigint;
        oldest_hour: Date | null;
        oldest_day: Date | null;
      }>
    >`
      SELECT
        COUNT(*) FILTER (WHERE created_at > now() - interval '1 hour') AS last_hour,
        COUNT(*) AS last_day,
        MIN(created_at) FILTER (WHERE created_at > now() - interval '1 hour') AS oldest_hour,
        MIN(created_at) AS oldest_day
      FROM maintenance_issues
      WHERE reported_by = ${userId}::uuid
        AND created_at > now() - interval '1 day'
    `;

    const row = rows[0];
    const lastHour = Number(row?.last_hour ?? 0);
    const lastDay = Number(row?.last_day ?? 0);

    if (lastHour >= limit.hour) {
      const oldestMs = row?.oldest_hour ? new Date(row.oldest_hour).getTime() : Date.now();
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestMs + 3600_000 - Date.now()) / 1000));
      throw new AppError(
        429,
        `Hourly report limit (${limit.hour}/hour) reached. Please try again later.`,
        'REPORT_RATE_LIMITED',
        { retryAfterSeconds, window: 'hour', limit: limit.hour }
      );
    }

    if (lastDay >= limit.day) {
      const oldestMs = row?.oldest_day ? new Date(row.oldest_day).getTime() : Date.now();
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestMs + 86400_000 - Date.now()) / 1000));
      throw new AppError(
        429,
        `Daily report limit (${limit.day}/day) reached. Please try again tomorrow.`,
        'REPORT_RATE_LIMITED',
        { retryAfterSeconds, window: 'day', limit: limit.day }
      );
    }
  }

  return {
    role: user.role,
    spamStrikes: user.spamStrikes,
  };
}

export interface UserBehaviorFeatures {
  userSpamRate: number;
  velocity: number;
  spamStrikes: number;
}

/**
 * Stage 4 User Behaviour features (computed before inserting the new issue).
 */
export async function getUserBehaviorFeatures(
  userId: string,
  spamStrikes: number
): Promise<UserBehaviorFeatures> {
  const rows = await prisma.$queryRaw<
    Array<{
      total_reports: bigint;
      confirmed_spam: bigint;
      reports_last_hour: bigint;
    }>
  >`
    SELECT
      COUNT(*) AS total_reports,
      COUNT(*) FILTER (WHERE spam_status = 'CONFIRMED_SPAM') AS confirmed_spam,
      COUNT(*) FILTER (WHERE created_at > now() - interval '1 hour') AS reports_last_hour
    FROM maintenance_issues
    WHERE reported_by = ${userId}::uuid
  `;

  const row = rows[0];
  const totalReports = Number(row?.total_reports ?? 0);
  const confirmedSpam = Number(row?.confirmed_spam ?? 0);
  const reportsInLastHour = Number(row?.reports_last_hour ?? 0);

  return {
    userSpamRate: (confirmedSpam + 1) / (totalReports + 2),
    velocity: clamp((reportsInLastHour - 2) / 3, 0, 1),
    spamStrikes,
  };
}

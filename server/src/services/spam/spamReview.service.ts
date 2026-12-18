import { IssuePriority, Prisma } from '@prisma/client';
import { ALGO } from '../../config/algorithms';
import { prisma } from '../../config/db';
import { SPAM } from '../../config/spam';
import { AppError, ConflictError, UnprocessableError } from '../../utils/errors';
import { createNotification, notifyAdmins } from '../notification.service';

export function computeAutoReleaseAt(createdAt: Date, priority: IssuePriority): Date {
  const slaHours = ALGO.slaHours[priority] ?? 72;
  const releaseHours = Math.min(SPAM.autoRelease.maxHours, slaHours * SPAM.autoRelease.slaFraction);
  return new Date(createdAt.getTime() + releaseHours * 3600 * 1000);
}

export async function getSpamQueue() {
  const items = await prisma.maintenanceIssue.findMany({
    where: { spamStatus: { in: ['QUARANTINED', 'FLAGGED'] } },
    include: {
      building: { select: { id: true, name: true, code: true } },
      classroom: { select: { id: true, roomCode: true, roomNumber: true } },
      reporter: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          spamStrikes: true,
          reportingBlockedUntil: true,
        },
      },
      images: { where: { imageType: 'REPORTED' } },
    },
    orderBy: [{ createdAt: 'asc' }],
  });

  const quarantined = items
    .filter((i) => i.spamStatus === 'QUARANTINED')
    .map((i) => ({
      ...i,
      spamScore: i.spamScore ? Number(i.spamScore) : null,
      autoReleaseAt: computeAutoReleaseAt(i.createdAt, i.priority),
    }))
    .sort((a, b) => a.autoReleaseAt.getTime() - b.autoReleaseAt.getTime());

  const flagged = items
    .filter((i) => i.spamStatus === 'FLAGGED')
    .map((i) => ({
      ...i,
      spamScore: i.spamScore ? Number(i.spamScore) : null,
      autoReleaseAt: null,
    }))
    .sort((a, b) => (b.spamScore ?? 0) - (a.spamScore ?? 0));

  return { queue: [...quarantined, ...flagged] };
}

export async function reviewSpamIssue(params: {
  issueId: string;
  adminId: string;
  verdict: 'NOT_SPAM' | 'SPAM';
  note?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const issue = await tx.maintenanceIssue.findUnique({
      where: { id: params.issueId },
      include: {
        building: true,
        classroom: true,
        reporter: { select: { id: true, spamStrikes: true } },
      },
    });
    if (!issue) {
      throw new AppError(404, 'Issue not found.', 'ISSUE_NOT_FOUND');
    }

    const now = new Date();

    if (params.verdict === 'NOT_SPAM') {
      const wasQuarantined = issue.spamStatus === 'QUARANTINED';
      const wasRejected = issue.status === 'REJECTED';

      const updated = await tx.maintenanceIssue.update({
        where: { id: issue.id },
        data: {
          spamStatus: 'CLEAN',
          spamReviewedBy: params.adminId,
          spamReviewedAt: now,
          ...(wasRejected ? { status: 'PENDING', resolutionNotes: null } : {}),
        },
      });

      if (wasRejected) {
        await tx.issueStatusHistory.create({
          data: {
            issueId: issue.id,
            fromStatus: 'REJECTED',
            toStatus: 'PENDING',
            changedBy: params.adminId,
            note: params.note ?? 'Appeal upheld — marked not spam',
          },
        });

        // Remove the strike that caused this rejection
        if (issue.reporter.spamStrikes > 0) {
          await tx.user.update({
            where: { id: issue.reportedBy },
            data: { spamStrikes: { decrement: 1 } },
          });
        }
      }

      if (wasQuarantined) {
        await notifyAdmins(
          {
            type: 'ISSUE_CREATED',
            title: `New ${issue.priority} Issue (${issue.complaintId})`,
            message: `${issue.category.replace(/_/g, ' ')} reported in ${issue.classroom?.roomCode ?? issue.building.name}.`,
            referenceType: 'ISSUE',
            referenceId: issue.id,
          },
          tx
        );
      }

      return updated;
    }

    // Verdict === 'SPAM'
    const updated = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: {
        spamStatus: 'CONFIRMED_SPAM',
        spamReviewedBy: params.adminId,
        spamReviewedAt: now,
        status: 'REJECTED',
        resolutionNotes: 'Not a valid maintenance report',
      },
    });

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: issue.status,
        toStatus: 'REJECTED',
        changedBy: params.adminId,
        note: params.note ?? 'Not a valid maintenance report',
      },
    });

    const newStrikes = issue.reporter.spamStrikes + 1;
    const shouldBlock = newStrikes >= SPAM.strikes.blockAt;
    const blockedUntil = shouldBlock
      ? new Date(now.getTime() + SPAM.strikes.blockDays * 24 * 3600 * 1000)
      : undefined;

    await tx.user.update({
      where: { id: issue.reportedBy },
      data: {
        spamStrikes: newStrikes,
        lastStrikeAt: now,
        ...(blockedUntil ? { reportingBlockedUntil: blockedUntil } : {}),
      },
    });

    await createNotification(
      {
        userId: issue.reportedBy,
        type: 'ISSUE_STATUS_UPDATED',
        title: `Issue ${issue.complaintId} Rejected`,
        message: 'Your maintenance report was closed as not a valid maintenance report.',
        referenceType: 'ISSUE',
        referenceId: issue.id,
      },
      tx
    );

    if (blockedUntil) {
      await createNotification(
        {
          userId: issue.reportedBy,
          type: 'REPORTING_BLOCKED',
          title: 'Reporting Privileges Suspended',
          message: `Reporting is blocked until ${blockedUntil.toISOString().slice(0, 10)}. Please contact the maintenance office.`,
          referenceType: 'ISSUE',
          referenceId: issue.id,
        },
        tx
      );
    }

    return updated;
  });
}

export async function appealSpamRejection(params: {
  issueId: string;
  userId: string;
  reason?: string;
}) {
  const issue = await prisma.maintenanceIssue.findUnique({
    where: { id: params.issueId },
    include: { statusHistory: true },
  });

  if (!issue) {
    throw new AppError(404, 'Issue not found.', 'ISSUE_NOT_FOUND');
  }
  if (issue.reportedBy !== params.userId) {
    throw new AppError(403, 'You can only appeal your own report.', 'FORBIDDEN');
  }
  if (issue.spamStatus !== 'CONFIRMED_SPAM' || issue.status !== 'REJECTED') {
    throw new UnprocessableError(
      'Only spam-rejected reports can be appealed.',
      'APPEAL_NOT_ELIGIBLE'
    );
  }
  if (issue.statusHistory.some((h) => h.note?.startsWith('Appeal submitted'))) {
    throw new ConflictError('This report has already been appealed once.', undefined, 'ALREADY_APPEALED');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.maintenanceIssue.update({
      where: { id: issue.id },
      data: { spamStatus: 'FLAGGED' },
    });

    await tx.issueStatusHistory.create({
      data: {
        issueId: issue.id,
        fromStatus: 'REJECTED',
        toStatus: 'REJECTED',
        changedBy: params.userId,
        note: params.reason?.trim()
          ? `Appeal submitted: ${params.reason.trim()}`
          : 'Appeal submitted',
      },
    });

    return updated;
  });
}

export async function setUserReportingBlock(params: {
  userId: string;
  blockedUntil: Date | null;
  resetStrikes?: boolean;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');

  return prisma.user.update({
    where: { id: params.userId },
    data: {
      reportingBlockedUntil: params.blockedUntil,
      ...(params.resetStrikes ? { spamStrikes: 0, lastStrikeAt: null } : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      spamStrikes: true,
      lastStrikeAt: true,
      reportingBlockedUntil: true,
    },
  });
}

export async function getSpamStats() {
  const [grouped, reviewedClean, autoReleasedCount] = await Promise.all([
    prisma.maintenanceIssue.groupBy({
      by: ['spamStatus'],
      _count: { _all: true },
    }),
    prisma.maintenanceIssue.count({
      where: { spamStatus: 'CLEAN', spamReviewedAt: { not: null } },
    }),
    prisma.issueStatusHistory.count({
      where: { note: 'Auto-released from quarantine' },
    }),
  ]);

  const counts = {
    CLEAN: 0,
    FLAGGED: 0,
    QUARANTINED: 0,
    CONFIRMED_SPAM: 0,
  };
  for (const row of grouped) {
    counts[row.spamStatus] = row._count._all;
  }

  const reviewedTotal = counts.CONFIRMED_SPAM + reviewedClean;
  const precision = reviewedTotal > 0 ? Number((counts.CONFIRMED_SPAM / reviewedTotal).toFixed(3)) : null;
  const falsePositiveRate =
    reviewedTotal > 0 ? Number((reviewedClean / reviewedTotal).toFixed(3)) : null;

  return {
    counts,
    reviewedTotal,
    reviewedClean,
    confirmedSpam: counts.CONFIRMED_SPAM,
    precision,
    falsePositiveRate,
    autoReleasedCount,
  };
}

/**
 * Every 10 minutes: auto-release quarantined reports past min(24h, 25% of SLA).
 */
export async function autoReleaseQuarantinedIssues(now: Date = new Date()): Promise<number> {
  const quarantined = await prisma.maintenanceIssue.findMany({
    where: { spamStatus: 'QUARANTINED' },
    include: { building: true, classroom: true },
  });

  let released = 0;
  for (const issue of quarantined) {
    const releaseAt = computeAutoReleaseAt(issue.createdAt, issue.priority);
    if (now < releaseAt) continue;

    await prisma.$transaction(async (tx) => {
      const res = await tx.maintenanceIssue.updateMany({
        where: { id: issue.id, spamStatus: 'QUARANTINED' },
        data: { spamStatus: 'FLAGGED' },
      });
      if (res.count === 0) return;

      await tx.issueStatusHistory.create({
        data: {
          issueId: issue.id,
          fromStatus: issue.status,
          toStatus: issue.status,
          changedBy: issue.reportedBy,
          note: 'Auto-released from quarantine',
        },
      });

      await notifyAdmins(
        {
          type: 'ISSUE_CREATED',
          title: `New ${issue.priority} Issue (${issue.complaintId})`,
          message: `${issue.category.replace(/_/g, ' ')} reported in ${issue.classroom?.roomCode ?? issue.building.name}.`,
          referenceType: 'ISSUE',
          referenceId: issue.id,
        },
        tx
      );
      released++;
    });
  }

  return released;
}

/**
 * Daily: expire strikes older than 90 days and clear expired reporting blocks.
 */
export async function expireStrikesAndBlocks(now: Date = new Date()): Promise<{
  expiredStrikes: number;
  clearedBlocks: number;
}> {
  const strikeCutoff = new Date(now.getTime() - SPAM.strikes.expireDays * 24 * 3600 * 1000);

  const [strikesRes, blocksRes] = await Promise.all([
    prisma.user.updateMany({
      where: {
        spamStrikes: { gt: 0 },
        lastStrikeAt: { lt: strikeCutoff },
      },
      data: { spamStrikes: 0, lastStrikeAt: null },
    }),
    prisma.user.updateMany({
      where: {
        reportingBlockedUntil: { lt: now },
      },
      data: { reportingBlockedUntil: null },
    }),
  ]);

  return {
    expiredStrikes: strikesRes.count,
    clearedBlocks: blocksRes.count,
  };
}

import cron from 'node-cron';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { createNotification, notifyAdmins } from '../services/notification.service';
import { refreshCampusDictionary } from '../services/spam/contentFeatures';
import { loadNaiveBayesModel, retrainNaiveBayes } from '../services/spam/naiveBayes';
import {
  autoReleaseQuarantinedIssues,
  expireStrikesAndBlocks,
} from '../services/spam/spamReview.service';
import { dateStrToPgDate, getCampusNow, hhmmToPgTime, pgDateToString, pgTimeToHHmm } from '../utils/time';

export async function completeExpiredBookings(now: Date = new Date()): Promise<number> {
  const campusNow = getCampusNow(now);
  const todayPg = dateStrToPgDate(campusNow.dateStr);
  const nowTimePg = hhmmToPgTime(campusNow.timeStr);

  const result = await prisma.booking.updateMany({
    where: {
      status: 'CONFIRMED',
      OR: [
        { bookingDate: { lt: todayPg } },
        {
          bookingDate: todayPg,
          endTime: { lte: nowTimePg },
        },
      ],
    },
    data: { status: 'COMPLETED' },
  });

  return result.count;
}

export async function expirePendingBookings(now: Date = new Date()): Promise<number> {
  const campusNow = getCampusNow(now);
  const todayPg = dateStrToPgDate(campusNow.dateStr);
  const nowTimePg = hhmmToPgTime(campusNow.timeStr);

  const expired = await prisma.booking.findMany({
    where: {
      status: 'PENDING_APPROVAL',
      OR: [
        { bookingDate: { lt: todayPg } },
        {
          bookingDate: todayPg,
          startTime: { lte: nowTimePg },
        },
      ],
    },
    include: { classroom: { select: { roomCode: true } } },
  });

  if (expired.length === 0) return 0;

  await prisma.$transaction(async (tx) => {
    await tx.booking.updateMany({
      where: { id: { in: expired.map((b) => b.id) } },
      data: {
        status: 'CANCELLED',
        cancellationReason: 'Expired without approval before start time.',
      },
    });

    for (const b of expired) {
      await createNotification(
        {
          userId: b.userId,
          type: 'BOOKING_CANCELLED',
          title: 'Booking Request Expired',
          message: `Your pending request for ${b.classroom.roomCode} on ${pgDateToString(b.bookingDate)} (${pgTimeToHHmm(b.startTime)}–${pgTimeToHHmm(b.endTime)}) expired without approval.`,
          referenceType: 'BOOKING',
          referenceId: b.id,
        },
        tx
      );
    }
  });

  return expired.length;
}

export async function sendOverdueIssueAlerts(now: Date = new Date()): Promise<number> {
  const overdueAssignments = await prisma.staffAssignment.findMany({
    where: {
      assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] },
      deadline: { lt: now },
      overdueNotifiedAt: null,
      issue: { status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'] } },
    },
    include: {
      issue: { include: { classroom: { select: { departmentCode: true } } } },
      staff: { include: { user: { select: { fullName: true } } } },
    },
  });

  if (overdueAssignments.length === 0) return 0;

  for (const a of overdueAssignments) {
    await prisma.$transaction(async (tx) => {
      await tx.staffAssignment.update({
        where: { id: a.id },
        data: { overdueNotifiedAt: now },
      });
      await notifyAdmins(
        {
          type: 'ISSUE_OVERDUE',
          title: `Overdue Issue (${a.issue.complaintId})`,
          message: `Issue ${a.issue.complaintId} (${a.issue.priority}) assigned to ${a.staff.user.fullName} has passed its SLA deadline.`,
          referenceType: 'ISSUE',
          referenceId: a.issueId,
          departmentCode: a.issue.classroom?.departmentCode,
        },
        tx
      );
    });
  }

  return overdueAssignments.length;
}

export async function sendCriticalUnassignedAlerts(now: Date = new Date()): Promise<number> {
  const threshold = new Date(now.getTime() - 30 * 60 * 1000);

  const criticalPending = await prisma.maintenanceIssue.findMany({
    where: {
      status: 'PENDING',
      priority: 'CRITICAL',
      createdAt: { lte: threshold },
      unassignedAlertAt: null,
      assignments: {
        none: { assignmentStatus: { in: ['ASSIGNED', 'ACCEPTED', 'ON_HOLD'] } },
      },
    },
    include: {
      building: { select: { name: true } },
      classroom: { select: { roomCode: true, departmentCode: true } },
    },
  });

  if (criticalPending.length === 0) return 0;

  for (const issue of criticalPending) {
    await prisma.$transaction(async (tx) => {
      await tx.maintenanceIssue.update({
        where: { id: issue.id },
        data: { unassignedAlertAt: now },
      });
      await notifyAdmins(
        {
          type: 'ISSUE_UNASSIGNED_ALERT',
          title: `CRITICAL Unassigned Alert (${issue.complaintId})`,
          message: `CRITICAL issue ${issue.complaintId} in ${issue.classroom?.roomCode ?? issue.building.name} has been unassigned for over 30 minutes.`,
          referenceType: 'ISSUE',
          referenceId: issue.id,
          departmentCode: issue.classroom?.departmentCode,
        },
        tx
      );
    });
  }

  return criticalPending.length;
}

export function startScheduler(): cron.ScheduledTask {
  // Warm up Naive Bayes model & campus dictionary on startup
  void loadNaiveBayesModel().catch((err) =>
    console.error('[Spam] Failed to load Naive Bayes model on startup:', err)
  );
  void refreshCampusDictionary().catch((err) =>
    console.error('[Spam] Failed to refresh campus dictionary on startup:', err)
  );

  // Every minute: complete expired bookings
  const bookingTask = cron.schedule('* * * * *', async () => {
    try {
      const [completed, expiredPending, overdueCount, criticalAlerts] = await Promise.all([
        completeExpiredBookings(),
        expirePendingBookings(),
        sendOverdueIssueAlerts(),
        sendCriticalUnassignedAlerts(),
      ]);
      if (completed + expiredPending + overdueCount + criticalAlerts > 0) {
        console.log(
          `[Scheduler] completed=${completed}, expiredPending=${expiredPending}, overdueAlerts=${overdueCount}, criticalUnassigned=${criticalAlerts}`
        );
      }
    } catch (err) {
      console.error('[Scheduler] Error running scheduled jobs:', err);
    }
  });

  // Every 10 minutes: auto-release quarantined reports past min(24h, 25% of SLA)
  cron.schedule('*/10 * * * *', async () => {
    try {
      const released = await autoReleaseQuarantinedIssues();
      if (released > 0) {
        console.log(`[Spam] Auto-released ${released} quarantined issue(s) to FLAGGED.`);
      }
    } catch (err) {
      console.error('[Spam] Error auto-releasing quarantined issues:', err);
    }
  });

  // Nightly at 02:00 campus time: retrain Naive Bayes & refresh dictionary
  cron.schedule(
    '0 2 * * *',
    async () => {
      try {
        const [nbRes, dictAdded] = await Promise.all([
          retrainNaiveBayes(),
          refreshCampusDictionary(),
        ]);
        console.log(
          `[Spam] Nightly retrain: ready=${nbRes.ready}, vocab=${nbRes.vocabSize}, dictAdded=${dictAdded}`
        );
      } catch (err) {
        console.error('[Spam] Error during nightly retrain:', err);
      }
    },
    { timezone: env.campusTimezone }
  );

  // Daily at 03:00 campus time: expire 90-day-old strikes and clear expired blocks
  cron.schedule(
    '0 3 * * *',
    async () => {
      try {
        const { expiredStrikes, clearedBlocks } = await expireStrikesAndBlocks();
        if (expiredStrikes > 0 || clearedBlocks > 0) {
          console.log(
            `[Spam] Daily cleanup: expiredStrikes=${expiredStrikes}, clearedBlocks=${clearedBlocks}`
          );
        }
      } catch (err) {
        console.error('[Spam] Error during daily strike/block cleanup:', err);
      }
    },
    { timezone: env.campusTimezone }
  );

  return bookingTask;
}

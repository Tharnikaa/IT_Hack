import cron from 'node-cron';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { refreshCampusDictionary } from '../services/spam/contentFeatures';
import { loadNaiveBayesModel, retrainNaiveBayes } from '../services/spam/naiveBayes';
import {
  autoReleaseQuarantinedIssues,
  expireStrikesAndBlocks,
} from '../services/spam/spamReview.service';
import { dateStrToPgDate, getCampusNow, hhmmToPgTime } from '../utils/time';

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
      const count = await completeExpiredBookings();
      if (count > 0) {
        console.log(`[Scheduler] Marked ${count} finished booking(s) as COMPLETED.`);
      }
    } catch (err) {
      console.error('[Scheduler] Error completing expired bookings:', err);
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

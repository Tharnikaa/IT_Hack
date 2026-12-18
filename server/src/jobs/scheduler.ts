import cron from 'node-cron';
import { prisma } from '../config/db';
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
  return cron.schedule('* * * * *', async () => {
    try {
      const count = await completeExpiredBookings();
      if (count > 0) {
        console.log(`[Scheduler] Marked ${count} finished booking(s) as COMPLETED.`);
      }
    } catch (err) {
      console.error('[Scheduler] Error completing expired bookings:', err);
    }
  });
}

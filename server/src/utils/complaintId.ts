import { Prisma } from '@prisma/client';
import { getCampusNow } from './time';

/**
 * Generates an atomic, gap-free complaint ID (CMP-YYYY-XXXX) inside a transaction.
 */
export async function generateComplaintId(tx: Prisma.TransactionClient, now: Date = new Date()): Promise<string> {
  const { year } = getCampusNow(now);
  const rows = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO complaint_counters (year, last_value)
    VALUES (${year}, 1)
    ON CONFLICT (year) DO UPDATE SET last_value = complaint_counters.last_value + 1
    RETURNING last_value
  `;
  const seq = rows[0].last_value;
  return `CMP-${year}-${String(seq).padStart(4, '0')}`;
}

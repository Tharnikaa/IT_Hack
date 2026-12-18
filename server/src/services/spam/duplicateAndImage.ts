import sharp from 'sharp';
import { prisma } from '../../config/db';
import { SPAM } from '../../config/spam';

/**
 * Compute 64-bit difference hash (dHash) of an image buffer as a 16-char hex string.
 */
export async function computeDHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

/**
 * Hamming distance between two 16-character hex dHash strings.
 */
export function hammingDistance(a: string, b: string): number {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x > 0n) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/**
 * Stage 3.1 & 3.2: Check whether the same user submitted an exact or near-exact (>0.8 pg_trgm)
 * description within the configured duplicate window (default 24h).
 */
export async function checkSelfDuplicate(
  userId: string,
  description: string,
  textHash: string
): Promise<number> {
  const cutoff = new Date(Date.now() - SPAM.duplicate.windowHours * 3600 * 1000);

  const exactMatch = await prisma.maintenanceIssue.findFirst({
    where: {
      reportedBy: userId,
      textHash,
      createdAt: { gt: cutoff },
    },
    select: { id: true },
  });

  if (exactMatch) return 1;

  const nearRows = await prisma.$queryRaw<Array<{ hit: number }>>`
    SELECT 1 AS hit
    FROM maintenance_issues
    WHERE reported_by = ${userId}::uuid
      AND created_at > ${cutoff}
      AND similarity(description, ${description}) > ${SPAM.duplicate.similarity}
    LIMIT 1
  `;

  return nearRows.length > 0 ? 1 : 0;
}

/**
 * Stage 3.3: Check whether any of the new REPORTED image dHashes match (Hamming <= 5)
 * any REPORTED image uploaded by the same user in the last 7 days.
 * Photos within the same report are never compared against each other.
 */
export async function checkImageReuse(userId: string, newHashes: string[]): Promise<number> {
  if (newHashes.length === 0) return 0;

  const cutoff = new Date(Date.now() - SPAM.image.windowDays * 24 * 3600 * 1000);
  const previousImages = await prisma.issueImage.findMany({
    where: {
      uploadedBy: userId,
      imageType: 'REPORTED',
      phash: { not: null },
      createdAt: { gt: cutoff },
    },
    select: { phash: true },
  });

  for (const prev of previousImages) {
    if (!prev.phash) continue;
    for (const h of newHashes) {
      if (hammingDistance(prev.phash, h) <= SPAM.image.maxHamming) {
        return 1;
      }
    }
  }

  return 0;
}

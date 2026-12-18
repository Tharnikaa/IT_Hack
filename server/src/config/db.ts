import { PrismaClient } from '@prisma/client';
import './env';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

const RETRYABLE_CODES = new Set(['40001', '40P01']);

export async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    const e = err as { code?: string; meta?: { code?: string } };
    const code = e?.meta?.code ?? e?.code;
    if (retries > 0 && code && (code === 'P2034' || RETRYABLE_CODES.has(code))) {
      return withRetry(fn, retries - 1);
    }
    throw err;
  }
}

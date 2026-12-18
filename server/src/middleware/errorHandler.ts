import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    if (
      err.statusCode === 429 &&
      err.details &&
      typeof err.details === 'object' &&
      'retryAfterSeconds' in err.details
    ) {
      res.setHeader('Retry-After', String((err.details as { retryAfterSeconds: number }).retryAfterSeconds));
    }
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.details,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.message,
      code: 'UPLOAD_ERROR',
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    res.status(400).json({
      error: 'Invalid query or request parameters.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const pgErr = err as { code?: string; meta?: { code?: string; target?: unknown } };
  const pgCode = pgErr?.meta?.code ?? pgErr?.code;

  if (pgCode === 'P2025') {
    res.status(404).json({
      error: 'Requested record was not found.',
      code: 'NOT_FOUND',
    });
    return;
  }

  if (pgCode === 'P2023') {
    res.status(400).json({
      error: 'Malformed identifier format.',
      code: 'INVALID_ID',
    });
    return;
  }

  // PostgreSQL exclusion constraint violation (23P01) -> 409 Conflict
  if (pgCode === '23P01') {
    res.status(409).json({
      error: 'Booking conflicts with an existing confirmed booking.',
      code: 'BOOKING_CONFLICT',
    });
    return;
  }

  // Unique constraint violation
  if (pgCode === 'P2002' || pgCode === '23505') {
    res.status(409).json({
      error: 'Resource already exists with the same unique identifier.',
      code: 'UNIQUE_VIOLATION',
    });
    return;
  }

  // Foreign key / restrict violation
  if (pgCode === 'P2003' || pgCode === '23503') {
    res.status(422).json({
      error: 'Operation blocked by existing dependent records.',
      code: 'DEPENDENCY_ERROR',
    });
    return;
  }

  // Check constraint violation
  if (pgCode === '23514') {
    res.status(400).json({
      error: 'Data violates database integrity constraints.',
      code: 'CHECK_VIOLATION',
    });
    return;
  }

  console.error('[Unhandled Error]', err);
  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}

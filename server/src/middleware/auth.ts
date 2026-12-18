import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { UserRole } from '@prisma/client';
import { prisma } from '../config/db';
import { verifyJwt } from '../utils/jwt';
import { AppError } from '../utils/errors';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  department: string | null;
  departmentCode: string | null;
  tokenVersion: number;
}

export function isCampusAdmin(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'DEAN';
}

export function isApproverRole(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'DEAN' || role === 'HOD';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function authenticateJWT(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'Missing or invalid authorization token', 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyJwt(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
        department: true,
        departmentCode: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'Account is inactive or does not exist', 'ACCOUNT_INACTIVE');
    }

    if (user.tokenVersion !== payload.tv) {
      throw new AppError(401, 'Session has been invalidated. Please log in again.', 'TOKEN_REVOKED');
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      department: user.department,
      departmentCode: user.departmentCode,
      tokenVersion: user.tokenVersion,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError(401, 'Invalid or expired token', 'INVALID_TOKEN'));
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'Insufficient permissions for this action', 'FORBIDDEN'));
      return;
    }
    next();
  };
}

// Keyed by IP + email, ignores successful logins
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip ?? 'unknown'}:${String(req.body?.email ?? '').toLowerCase()}`,
  message: { error: 'Too many failed login attempts. Please try again later.', code: 'RATE_LIMITED' },
});

// Broader IP-only limiter to blunt email-rotation attacks
export const authIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests from this IP.', code: 'RATE_LIMITED' },
});

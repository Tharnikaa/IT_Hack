import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../config/db';
import { authenticateJWT, authIpLimiter, loginLimiter } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AppError } from '../utils/errors';
import { signJwt } from '../utils/jwt';

const router = Router();

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[0-9]/, 'Password must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain a special character');

const registerSchema = z.object({
  fullName: z.string().min(2).max(255),
  email: z.string().email().max(255),
  password: strongPassword,
  department: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
});

const loginSchema = z
  .object({
    email: z.string().min(1).optional(),
    username: z.string().min(1).optional(),
    identifier: z.string().min(1).optional(),
    password: z.string().min(1),
  })
  .refine((d) => Boolean(d.email || d.username || d.identifier), {
    message: 'Email or username is required.',
  });

const studentRegSchema = z.object({
  regNumber: z.string().trim().min(3, 'Registration number is required').max(60),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: strongPassword,
});

router.use(authIpLimiter);

// Public registration ALWAYS creates a STUDENT; any role field is ignored
router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'Email is already registered.', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const user = await prisma.user.create({
      data: {
        fullName: req.body.fullName.trim(),
        email,
        passwordHash,
        role: 'STUDENT',
        department: req.body.department ?? null,
        phone: req.body.phone ?? null,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        department: true,
        phone: true,
        tokenVersion: true,
      },
    });

    const token = signJwt({
      userId: user.id,
      role: user.role,
      email: user.email,
      tv: user.tokenVersion,
    });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        department: user.department,
        phone: user.phone,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', loginLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const rawIdentifier = String(req.body.identifier || req.body.email || req.body.username || '')
      .toLowerCase()
      .trim();

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: rawIdentifier }, { username: rawIdentifier }],
      },
    });
    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid credentials.', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(req.body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid credentials.', 'INVALID_CREDENTIALS');
    }

    const token = signJwt({
      userId: user.id,
      role: user.role,
      email: user.email,
      tv: user.tokenVersion,
    });

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        regNumber: user.regNumber,
        email: user.email,
        role: user.role,
        department: user.department,
        departmentCode: user.departmentCode,
        phone: user.phone,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Passwordless student login via Registration Number (students imported by Dean)
router.post('/student-reg', loginLimiter, validateBody(studentRegSchema), async (req, res, next) => {
  try {
    const regNumber = req.body.regNumber.trim();
    const user = await prisma.user.findFirst({
      where: {
        role: 'STUDENT',
        isActive: true,
        regNumber: { equals: regNumber, mode: 'insensitive' },
      },
    });

    if (!user) {
      throw new AppError(
        401,
        `Registration number "${regNumber}" was not found. Please contact the Dean's office.`,
        'STUDENT_NOT_FOUND'
      );
    }

    const token = signJwt({
      userId: user.id,
      role: user.role,
      email: user.email,
      tv: user.tokenVersion,
    });

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        regNumber: user.regNumber,
        email: user.email,
        role: user.role,
        department: user.department,
        departmentCode: user.departmentCode,
        phone: user.phone,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticateJWT, (_req, res) => {
  res.json({ message: 'Logged out successfully.' });
});

const demoLoginSchema = z.object({
  email: z.string().email().optional(),
  role: z.enum(['DEAN', 'HOD', 'FACULTY', 'MAINTENANCE_STAFF', 'STUDENT']).optional(),
  departmentCode: z.string().max(20).optional(),
});

// Non-production demo quick-login without embedding passwords in client code
router.post('/demo-login', loginLimiter, validateBody(demoLoginSchema), async (req, res, next) => {
  try {
    if (env.nodeEnv === 'production') {
      throw new AppError(403, 'Demo login is disabled in production.', 'FORBIDDEN');
    }

    const { email, role, departmentCode } = req.body as z.infer<typeof demoLoginSchema>;
    const user = await prisma.user.findFirst({
      where: {
        isActive: true,
        ...(email ? { email: email.toLowerCase().trim() } : {}),
        ...(role ? { role } : {}),
        ...(departmentCode ? { departmentCode } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });

    if (!user) {
      throw new AppError(404, 'Demo account not found.', 'USER_NOT_FOUND');
    }

    const token = signJwt({
      userId: user.id,
      role: user.role,
      email: user.email,
      tv: user.tokenVersion,
    });

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        regNumber: user.regNumber,
        email: user.email,
        role: user.role,
        department: user.department,
        departmentCode: user.departmentCode,
        phone: user.phone,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticateJWT, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        fullName: true,
        username: true,
        regNumber: true,
        email: true,
        role: true,
        department: true,
        departmentCode: true,
        phone: true,
        isActive: true,
        createdAt: true,
        staffProfile: true,
      },
    });
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.patch('/password', authenticateJWT, validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError(404, 'User not found.');

    const valid = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD');
    }

    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    });

    const token = signJwt({
      userId: updated.id,
      role: updated.role,
      email: updated.email,
      tv: updated.tokenVersion,
    });

    res.json({ token, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

export default router;

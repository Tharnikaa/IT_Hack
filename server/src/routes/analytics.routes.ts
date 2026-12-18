import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import {
  getAnalyticsOverview,
  getMaintenanceTrends,
  getStaffPerformance,
  getUtilizationAnalytics,
} from '../services/analytics.service';
import { AppError } from '../utils/errors';

const router = Router();
router.use(authenticateJWT, authorizeRoles('ADMIN', 'DEAN', 'HOD'));

const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

router.get('/overview', async (_req, res, next) => {
  try {
    const overview = await getAnalyticsOverview();
    res.json(overview);
  } catch (err) {
    next(err);
  }
});

router.get('/utilization', async (req, res, next) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    if (from && !dateStrSchema.safeParse(from).success) {
      throw new AppError(400, 'Invalid "from" date (expected YYYY-MM-DD).', 'VALIDATION_ERROR');
    }
    if (to && !dateStrSchema.safeParse(to).success) {
      throw new AppError(400, 'Invalid "to" date (expected YYYY-MM-DD).', 'VALIDATION_ERROR');
    }
    const data = await getUtilizationAnalytics(from, to);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/maintenance-trends', async (req, res, next) => {
  try {
    const daysRaw = typeof req.query.days === 'string' ? Number(req.query.days) : 14;
    if (Number.isNaN(daysRaw) || daysRaw < 1 || daysRaw > 90) {
      throw new AppError(400, 'days must be a number between 1 and 90.', 'VALIDATION_ERROR');
    }
    const data = await getMaintenanceTrends(daysRaw);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/staff-performance', async (_req, res, next) => {
  try {
    const data = await getStaffPerformance();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;

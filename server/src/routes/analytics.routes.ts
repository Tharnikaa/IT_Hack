import { Router } from 'express';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { getAnalyticsOverview, getUtilizationAnalytics } from '../services/analytics.service';

const router = Router();
router.use(authenticateJWT, authorizeRoles('ADMIN'));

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
    const data = await getUtilizationAnalytics(from, to);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { prisma } from '../config/db';
import { authenticateJWT } from '../middleware/auth';
import { listUserNotifications } from '../services/notification.service';

const router = Router();
router.use(authenticateJWT);

router.get('/', async (req, res, next) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const limit = q.limit ? Math.min(Number(q.limit), 50) : 20;
    const cursor =
      q.cursorCreatedAt && q.cursorId
        ? { createdAt: q.cursorCreatedAt, id: q.cursorId }
        : undefined;

    const result = await listUserNotifications(req.user!.id, limit, cursor);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: { isRead: true },
    });
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticateJWT, authorizeRoles } from '../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import { getFloorMap } from '../services/classroom.service';
import { AppError, UnprocessableError } from '../utils/errors';
import { param } from '../utils/params';

const router = Router();
router.use(authenticateJWT);

const buildingSchema = z.object({
  name: z.string().min(2).max(255),
  code: z.string().min(1).max(50),
  blockName: z.string().max(120).optional(),
  description: z.string().optional(),
});

const floorSchema = z.object({
  buildingId: z.string().uuid(),
  floorNumber: z.number().int(),
  floorName: z.string().min(1).max(120),
  layoutWidth: z.number().int().min(100).optional(),
  layoutHeight: z.number().int().min(100).optional(),
  layoutJson: z.record(z.unknown()).optional(),
});

router.get('/buildings', async (_req, res, next) => {
  try {
    const buildings = await prisma.building.findMany({
      where: { deletedAt: null },
      include: {
        floors: {
          where: { deletedAt: null },
          orderBy: { floorNumber: 'asc' },
          include: {
            _count: { select: { classrooms: { where: { deletedAt: null } } } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    res.json({
      buildings: buildings.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        blockName: b.blockName,
        description: b.description,
        totalFloors: b.floors.length,
        floors: b.floors.map((f) => ({
          id: f.id,
          floorNumber: f.floorNumber,
          floorName: f.floorName,
          classroomCount: f._count.classrooms,
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/buildings', authorizeRoles('ADMIN'), validateBody(buildingSchema), async (req, res, next) => {
  try {
    const building = await prisma.building.create({
      data: {
        name: req.body.name.trim(),
        code: req.body.code.trim().toUpperCase(),
        blockName: req.body.blockName ?? null,
        description: req.body.description ?? null,
      },
    });
    res.status(201).json({ building });
  } catch (err) {
    next(err);
  }
});

router.put('/buildings/:id', authorizeRoles('ADMIN'), validateBody(buildingSchema.partial()), async (req, res, next) => {
  try {
    const building = await prisma.building.update({
      where: { id: param(req.params.id) },
      data: req.body,
    });
    res.json({ building });
  } catch (err) {
    next(err);
  }
});

router.delete('/buildings/:id', authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const activeFloors = await prisma.floor.count({
      where: { buildingId: param(req.params.id), deletedAt: null },
    });
    if (activeFloors > 0) {
      throw new UnprocessableError('Cannot delete building with active floors.', 'HAS_DEPENDENTS');
    }
    await prisma.building.update({
      where: { id: param(req.params.id) },
      data: { deletedAt: new Date() },
    });
    res.json({ message: 'Building soft-deleted.' });
  } catch (err) {
    next(err);
  }
});

router.get('/buildings/:id/floors', async (req, res, next) => {
  try {
    const floors = await prisma.floor.findMany({
      where: { buildingId: param(req.params.id), deletedAt: null },
      orderBy: { floorNumber: 'asc' },
    });
    res.json({ floors });
  } catch (err) {
    next(err);
  }
});

router.get('/floors/:id', async (req, res, next) => {
  try {
    const floor = await prisma.floor.findFirst({
      where: { id: param(req.params.id), deletedAt: null },
      include: { building: true },
    });
    if (!floor) throw new AppError(404, 'Floor not found.');
    res.json({ floor });
  } catch (err) {
    next(err);
  }
});

const floorMapQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid calendar date')
    .optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
});

router.get(
  '/floors/:floorId/map',
  validateParams(z.object({ floorId: z.string().uuid() })),
  validateQuery(floorMapQuerySchema),
  async (req, res, next) => {
  try {
    const { date, startTime, endTime } = req.query as Record<string, string | undefined>;
    const mapData = await getFloorMap(param(req.params.floorId), { date, startTime, endTime });
    if (!mapData) throw new AppError(404, 'Floor not found.');
    res.json(mapData);
  } catch (err) {
    next(err);
  }
});

router.post('/floors', authorizeRoles('ADMIN'), validateBody(floorSchema), async (req, res, next) => {
  try {
    const floor = await prisma.floor.create({
      data: {
        buildingId: req.body.buildingId,
        floorNumber: req.body.floorNumber,
        floorName: req.body.floorName,
        layoutWidth: req.body.layoutWidth ?? 1000,
        layoutHeight: req.body.layoutHeight ?? 600,
        layoutJson: req.body.layoutJson ?? undefined,
      },
    });
    res.status(201).json({ floor });
  } catch (err) {
    next(err);
  }
});

router.put('/floors/:id', authorizeRoles('ADMIN'), validateBody(floorSchema.partial()), async (req, res, next) => {
  try {
    const floor = await prisma.floor.update({
      where: { id: param(req.params.id) },
      data: req.body,
    });
    res.json({ floor });
  } catch (err) {
    next(err);
  }
});

router.delete('/floors/:id', authorizeRoles('ADMIN'), async (req, res, next) => {
  try {
    const activeRooms = await prisma.classroom.count({
      where: { floorId: param(req.params.id), deletedAt: null },
    });
    if (activeRooms > 0) {
      throw new UnprocessableError('Cannot delete floor with active classrooms.', 'HAS_DEPENDENTS');
    }
    await prisma.floor.update({
      where: { id: param(req.params.id) },
      data: { deletedAt: new Date() },
    });
    res.json({ message: 'Floor soft-deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;

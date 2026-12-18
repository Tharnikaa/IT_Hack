import request from 'supertest';
import { signJwt } from '../src/utils/jwt';

const mockUserDean = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dean@mitindia.edu',
  role: 'DEAN',
  fullName: 'Dr. Jayashree',
  department: 'MIT Campus Administration',
  departmentCode: null,
  isActive: true,
  tokenVersion: 0,
};

const mockUserStudent = {
  id: '00000000-0000-4000-8000-000000000002',
  email: '2023506001@mitindia.edu',
  role: 'STUDENT',
  fullName: 'Divya Krishnan',
  department: 'Information Technology',
  departmentCode: 'IT',
  isActive: true,
  tokenVersion: 0,
};

const mockUserStaff = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'staff@campus360.edu',
  role: 'MAINTENANCE_STAFF',
  fullName: 'Karthik Electricals',
  department: 'Campus Facilities',
  departmentCode: null,
  isActive: true,
  tokenVersion: 0,
};

const mockPrisma: any = {
  user: {
    findUnique: jest.fn(({ where }: any) => {
      if (where.id === mockUserDean.id) return Promise.resolve(mockUserDean);
      if (where.id === mockUserStudent.id) return Promise.resolve(mockUserStudent);
      if (where.id === mockUserStaff.id) return Promise.resolve(mockUserStaff);
      return Promise.resolve(null);
    }),
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
  },
  booking: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
  },
  classroom: {
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
  },
  maintenanceIssue: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  maintenanceStaff: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  staffAssignment: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  issueStatusHistory: { create: jest.fn() },
  classroomFacility: { update: jest.fn() },
  notification: { create: jest.fn(), createMany: jest.fn() },
  $transaction: jest.fn((fn: any) => fn(mockPrisma)),
  $queryRaw: jest.fn().mockResolvedValue([]),
};

jest.mock('../src/config/db', () => ({
  prisma: mockPrisma,
  withRetry: (fn: any) => fn(),
}));

import { createApp } from '../src/app';

const app = createApp();

const deanToken = signJwt({
  userId: mockUserDean.id,
  role: 'DEAN' as any,
  email: mockUserDean.email,
  tv: 0,
});

const studentToken = signJwt({
  userId: mockUserStudent.id,
  role: 'STUDENT' as any,
  email: mockUserStudent.email,
  tv: 0,
});

const staffToken = signJwt({
  userId: mockUserStaff.id,
  role: 'MAINTENANCE_STAFF' as any,
  email: mockUserStaff.email,
  tv: 0,
});

describe('Express Integration: Auth, RBAC, Validation & P1 Endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /api/health returns 200', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/bookings');
    expect(res.status).toBe(401);
  });

  it('enforces RBAC: STUDENT cannot approve a booking (403)', async () => {
    const res = await request(app)
      .patch('/api/bookings/00000000-0000-4000-8000-000000000099/approve')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 400 on invalid query/param inputs instead of 500', async () => {
    const r1 = await request(app)
      .get('/api/classrooms?roomType=BOGUS')
      .set('Authorization', `Bearer ${deanToken}`);
    expect(r1.status).toBe(400);

    const r2 = await request(app)
      .get('/api/classrooms/not-a-uuid')
      .set('Authorization', `Bearer ${deanToken}`);
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .get('/api/bookings?status=BOGUS')
      .set('Authorization', `Bearer ${deanToken}`);
    expect(r3.status).toBe(400);

    const r4 = await request(app)
      .get('/api/issues?status=BOGUS')
      .set('Authorization', `Bearer ${deanToken}`);
    expect(r4.status).toBe(400);

    const r5 = await request(app)
      .get('/api/analytics/utilization?from=bad&to=bad')
      .set('Authorization', `Bearer ${deanToken}`);
    expect(r5.status).toBe(400);
  });

  it('PATCH /api/bookings/:id/reject requires non-empty reason (400)', async () => {
    const res = await request(app)
      .patch('/api/bookings/00000000-0000-4000-8000-000000000099/reject')
      .set('Authorization', `Bearer ${deanToken}`)
      .send({ reason: '   ' });
    expect(res.status).toBe(400);
  });

  it('PATCH /api/bookings/:id/approve confirms a PENDING_APPROVAL booking for DEAN', async () => {
    const bookingId = '00000000-0000-4000-8000-000000000101';
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      id: bookingId,
      classroomId: '00000000-0000-4000-8000-000000000201',
      userId: mockUserStudent.id,
      title: 'Project Review',
      purpose: null,
      expectedAttendees: 30,
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T10:00:00.000Z'),
      endTime: new Date('1970-01-01T11:00:00.000Z'),
      status: 'PENDING_APPROVAL',
      cancellationReason: null,
      rejectionReason: null,
      createdAt: new Date(),
      classroom: { id: '00000000-0000-4000-8000-000000000201', roomCode: 'IT-101', roomNumber: '101', seatingCapacity: 60, status: 'ACTIVE', departmentCode: 'IT' },
      user: mockUserStudent,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce(null);
    mockPrisma.booking.update.mockResolvedValueOnce({
      id: bookingId,
      classroomId: '00000000-0000-4000-8000-000000000201',
      userId: mockUserStudent.id,
      title: 'Project Review',
      purpose: null,
      expectedAttendees: 30,
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T10:00:00.000Z'),
      endTime: new Date('1970-01-01T11:00:00.000Z'),
      status: 'CONFIRMED',
      cancellationReason: null,
      rejectionReason: null,
      createdAt: new Date(),
      classroom: { roomCode: 'IT-101', roomNumber: '101', seatingCapacity: 60 },
      user: mockUserStudent,
    });

    const res = await request(app)
      .patch(`/api/bookings/${bookingId}/approve`)
      .set('Authorization', `Bearer ${deanToken}`);
    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe('CONFIRMED');
  });

  it('GET /api/staff/suggestions ranks staff by specialization and workload', async () => {
    const issueId = '00000000-0000-4000-8000-000000000301';
    mockPrisma.maintenanceIssue.findUnique.mockResolvedValueOnce({
      id: issueId,
      category: 'ELECTRICAL',
      aiPredictedCategory: null,
      priority: 'HIGH',
    });
    mockPrisma.maintenanceStaff.findMany.mockResolvedValueOnce([
      {
        id: 'staff-1',
        userId: mockUserStaff.id,
        specializations: ['ELECTRICAL'],
        isAvailable: true,
        maxActiveTasks: 5,
        user: mockUserStaff,
        assignments: [{ id: 'a1' }],
      },
      {
        id: 'staff-2',
        userId: 'u-other',
        specializations: ['PLUMBING'],
        isAvailable: true,
        maxActiveTasks: 5,
        user: { id: 'u-other', fullName: 'Plumber', email: 'p@c.edu', phone: null },
        assignments: [],
      },
    ]);

    const res = await request(app)
      .get(`/api/staff/suggestions?issueId=${issueId}`)
      .set('Authorization', `Bearer ${deanToken}`);
    expect(res.status).toBe(200);
    expect(res.body.suggestions).toHaveLength(2);
    expect(res.body.suggestions[0].staffId).toBe('staff-1');
    expect(res.body.suggestions[0].specializationMatch).toBe(true);
  });

  it('PATCH /api/assignments/:id/decline returns issue to PENDING for assigned staff', async () => {
    const assignmentId = '00000000-0000-4000-8000-000000000401';
    mockPrisma.staffAssignment.findUnique.mockResolvedValueOnce({
      id: assignmentId,
      issueId: 'issue-1',
      assignmentStatus: 'ASSIGNED',
      staff: { userId: mockUserStaff.id, user: mockUserStaff },
      issue: { id: 'issue-1', complaintId: 'CMP-2026-0001', status: 'ASSIGNED', classroom: { departmentCode: 'IT' } },
    });
    mockPrisma.staffAssignment.update.mockResolvedValueOnce({ id: assignmentId, assignmentStatus: 'DECLINED' });
    mockPrisma.maintenanceIssue.update.mockResolvedValueOnce({ id: 'issue-1', status: 'PENDING' });

    const res = await request(app)
      .patch(`/api/assignments/${assignmentId}/decline`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ reason: 'On leave today' });
    expect(res.status).toBe(200);
    expect(res.body.issue.status).toBe('PENDING');
  });
});

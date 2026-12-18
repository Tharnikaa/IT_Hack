import { ConflictError } from '../src/utils/errors';

const CLASSROOM_ID = '11111111-1111-4111-8111-111111111111';
const ALT_ROOM_WITH_FACILITIES = '22222222-2222-4222-8222-222222222222';
const FAC_PROJECTOR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAC_AC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let committedBookings: Array<{
  id: string;
  classroomId: string;
  title: string;
  startTime: Date;
  endTime: Date;
}> = [];
let lockQueue: Promise<void> = Promise.resolve();

const mockSearchClassrooms = jest.fn().mockResolvedValue([
  {
    id: ALT_ROOM_WITH_FACILITIES,
    roomCode: 'ALHC-102',
    roomNumber: '102',
    seatingCapacity: 60,
    computedStatus: 'AVAILABLE',
    fitScore: 0.95,
  },
]);

jest.mock('../src/services/classroom.service', () => ({
  searchClassrooms: (...args: unknown[]) => mockSearchClassrooms(...args),
}));

const mockPrisma: any = {
  user: {
    findUnique: jest.fn().mockResolvedValue({ role: 'FACULTY' }),
  },
  booking: {
    findUnique: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn(async ({ data }: any) => {
      const record = {
        id: `bk-${committedBookings.length + 1}`,
        classroomId: data.classroomId,
        userId: data.userId,
        title: data.title,
        purpose: data.purpose,
        expectedAttendees: data.expectedAttendees,
        bookingDate: data.bookingDate,
        startTime: data.startTime,
        endTime: data.endTime,
        status: data.status,
        rejectionReason: null,
        createdAt: new Date(),
        classroom: {
          roomCode: 'ALHC-101',
          roomNumber: '101',
          seatingCapacity: 60,
        },
      };
      committedBookings.push({
        id: record.id,
        classroomId: record.classroomId,
        title: record.title,
        startTime: record.startTime,
        endTime: record.endTime,
      });
      return record;
    }),
  },
  classroom: {
    findUnique: jest.fn().mockResolvedValue({
      id: CLASSROOM_ID,
      floor: { buildingId: 'b-alhc', floorNumber: 1 },
      facilities: [
        { facilityId: FAC_PROJECTOR },
        { facilityId: FAC_AC },
      ],
    }),
  },
  notification: {
    create: jest.fn().mockResolvedValue({}),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
    const sql = strings.join(' ');
    if (sql.includes('FROM classrooms')) {
      return [
        {
          id: CLASSROOM_ID,
          status: 'ACTIVE',
          seating_capacity: 60,
          deleted_at: null,
          room_code: 'ALHC-101',
        },
      ];
    }
    if (sql.includes('FROM bookings')) {
      return committedBookings.map((b) => ({
        id: b.id,
        title: b.title,
        start_time: b.startTime,
        end_time: b.endTime,
      }));
    }
    return [];
  }),
  $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => {
    // Simulate PostgreSQL FOR UPDATE row-lock serialization on the classroom row
    const prev = lockQueue;
    let release!: () => void;
    lockQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      return await fn(mockPrisma);
    } finally {
      release();
    }
  }),
};

jest.mock('../src/config/db', () => ({
  prisma: mockPrisma,
  withRetry: (fn: () => Promise<any>) => fn(),
}));

import { createBooking } from '../src/services/booking.service';

describe('Parallel booking concurrency & facility-filtered alternatives', () => {
  beforeEach(() => {
    committedBookings = [];
    lockQueue = Promise.resolve();
    jest.clearAllMocks();
  });

  it('allows only one of two concurrent overlapping bookings and returns facility-filtered alternatives', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    const payloadA = {
      classroomId: CLASSROOM_ID,
      userId: 'user-a',
      userRole: 'FACULTY' as const,
      title: 'Distributed Systems Lecture',
      purpose: 'Lecture',
      expectedAttendees: 40,
      bookingDate: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
    };

    const payloadB = {
      ...payloadA,
      userId: 'user-b',
      title: 'AI Lab Seminar',
    };

    const results = await Promise.allSettled([
      createBooking(payloadA),
      createBooking(payloadB),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    if (fulfilled.length !== 1) {
      throw new Error(`Expected 1 fulfilled, got ${fulfilled.length}. Rejections: ${rejected.map((r) => String(r.reason?.stack || r.reason)).join(' | ')}`);
    }
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictError);
    expect(rejected[0].reason.code).toBe('BOOKING_CONFLICT');
    expect(rejected[0].reason.details.alternatives).toBeDefined();
    expect(rejected[0].reason.details.alternatives.otherRooms).toHaveLength(1);

    // Verify computeAlternatives filtered by the target room's operational facilities
    expect(mockSearchClassrooms).toHaveBeenCalledWith(
      expect.objectContaining({
        facilities: [FAC_PROJECTOR, FAC_AC],
        availableOnly: true,
        minCapacity: 40,
      })
    );
  });
});

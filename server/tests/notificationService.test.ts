import { NotificationType, Prisma, UserRole } from '@prisma/client';
import { createNotification } from '../src/services/notification.service';

function makeMockTx(role: UserRole) {
  const create = jest.fn().mockResolvedValue({ id: 'notif-1' });
  const findUnique = jest.fn().mockResolvedValue({ role });
  const tx = {
    user: { findUnique },
    notification: { create },
  } as unknown as Prisma.TransactionClient;
  return { tx, findUnique, create };
}

describe('Notification Service - Faculty Filter', () => {
  it('sends BOOKING_CONFIRMED notifications to FACULTY', async () => {
    const { tx, create } = makeMockTx(UserRole.FACULTY);
    const res = await createNotification(
      {
        userId: 'faculty-1',
        type: NotificationType.BOOKING_CONFIRMED,
        title: 'Booking Confirmed',
        message: 'Room allocated.',
      },
      tx
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ id: 'notif-1' });
  });

  it('skips non-booking notifications for FACULTY', async () => {
    const blockedTypes: NotificationType[] = [
      NotificationType.BOOKING_REQUESTED,
      NotificationType.ISSUE_STATUS_UPDATED,
      NotificationType.ISSUE_RESOLVED,
      NotificationType.ISSUE_OVERDUE,
    ];

    for (const type of blockedTypes) {
      const { tx, create } = makeMockTx(UserRole.FACULTY);
      const res = await createNotification(
        {
          userId: 'faculty-1',
          type,
          title: 'Other',
          message: 'Should not be sent to faculty.',
        },
        tx
      );
      expect(create).not.toHaveBeenCalled();
      expect(res).toBeNull();
    }
  });

  it('allows booking outcome and reported issue notifications for STUDENT, and blocks others', async () => {
    const allowedForStudent: NotificationType[] = [
      NotificationType.BOOKING_CONFIRMED,
      NotificationType.BOOKING_REJECTED,
      NotificationType.BOOKING_CANCELLED,
      NotificationType.ISSUE_STATUS_UPDATED,
      NotificationType.ISSUE_RESOLVED,
      NotificationType.ISSUE_REOPENED,
    ];
    for (const type of allowedForStudent) {
      const { tx, create } = makeMockTx(UserRole.STUDENT);
      await createNotification(
        {
          userId: 'student-1',
          type,
          title: 'Allowed',
          message: 'Allowed for student.',
        },
        tx
      );
      expect(create).toHaveBeenCalledTimes(1);
    }

    const blockedForStudent: NotificationType[] = [
      NotificationType.BOOKING_REQUESTED,
      NotificationType.ISSUE_ASSIGNED,
      NotificationType.ISSUE_OVERDUE,
    ];
    for (const type of blockedForStudent) {
      const { tx, create } = makeMockTx(UserRole.STUDENT);
      const res = await createNotification(
        {
          userId: 'student-1',
          type,
          title: 'Blocked',
          message: 'Should not be sent to student.',
        },
        tx
      );
      expect(create).not.toHaveBeenCalled();
      expect(res).toBeNull();
    }
  });

  it('only sends ISSUE_ASSIGNED notifications to MAINTENANCE_STAFF', async () => {
    const { tx: allowedTx, create: allowedCreate } = makeMockTx(UserRole.MAINTENANCE_STAFF);
    await createNotification(
      {
        userId: 'staff-1',
        type: NotificationType.ISSUE_ASSIGNED,
        title: 'New Task Assigned',
        message: 'New repair assigned.',
      },
      allowedTx
    );
    expect(allowedCreate).toHaveBeenCalledTimes(1);

    const blockedForStaff: NotificationType[] = [
      NotificationType.BOOKING_CONFIRMED,
      NotificationType.BOOKING_CANCELLED,
      NotificationType.ISSUE_STATUS_UPDATED,
      NotificationType.ISSUE_RESOLVED,
    ];
    for (const type of blockedForStaff) {
      const { tx, create } = makeMockTx(UserRole.MAINTENANCE_STAFF);
      const res = await createNotification(
        {
          userId: 'staff-1',
          type,
          title: 'Blocked',
          message: 'Should not be sent to maintenance staff.',
        },
        tx
      );
      expect(create).not.toHaveBeenCalled();
      expect(res).toBeNull();
    }
  });
});

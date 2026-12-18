import { NotificationRefType, NotificationType, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../config/db';

export async function createNotification(
  params: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    referenceType?: NotificationRefType;
    referenceId?: string;
  },
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  const recipient = await client.user.findUnique({
    where: { id: params.userId },
    select: { role: true },
  });

  // Faculty should receive booking lifecycle notifications (allocated, rejected, cancelled).
  const facultyAllowedTypes: NotificationType[] = [
    NotificationType.BOOKING_CONFIRMED,
    NotificationType.BOOKING_REJECTED,
    NotificationType.BOOKING_CANCELLED,
  ];
  if (recipient?.role === UserRole.FACULTY && !facultyAllowedTypes.includes(params.type)) {
    return null;
  }

  // Students should receive booking outcomes and their reported issue notifications.
  const studentAllowedTypes: NotificationType[] = [
    NotificationType.BOOKING_CONFIRMED,
    NotificationType.BOOKING_REJECTED,
    NotificationType.BOOKING_CANCELLED,
    NotificationType.ISSUE_STATUS_UPDATED,
    NotificationType.ISSUE_RESOLVED,
    NotificationType.ISSUE_REOPENED,
  ];
  if (recipient?.role === UserRole.STUDENT && !studentAllowedTypes.includes(params.type)) {
    return null;
  }

  // Repair/maintenance staff should only receive new repair assignment (ISSUE_ASSIGNED) notifications.
  if (
    recipient?.role === UserRole.MAINTENANCE_STAFF &&
    params.type !== NotificationType.ISSUE_ASSIGNED
  ) {
    return null;
  }

  return client.notification.create({
    data: {
      userId: params.userId,
      type: params.type,
      title: params.title,
      message: params.message,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
    },
  });
}

export async function notifyAdmins(
  params: {
    type: NotificationType;
    title: string;
    message: string;
    referenceType?: NotificationRefType;
    referenceId?: string;
    departmentCode?: string | null;
  },
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  const admins = await client.user.findMany({
    where: {
      isActive: true,
      OR: [
        { role: { in: [UserRole.ADMIN, UserRole.DEAN] } },
        ...(params.departmentCode
          ? [{ role: UserRole.HOD, departmentCode: params.departmentCode }]
          : []),
      ],
    },
    select: { id: true },
  });

  if (admins.length === 0) return;

  await client.notification.createMany({
    data: admins.map((a) => ({
      userId: a.id,
      type: params.type,
      title: params.title,
      message: params.message,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
    })),
  });
}

export async function listUserNotifications(
  userId: string,
  limit = 20,
  cursor?: { createdAt: string; id: string }
) {
  const rows = await prisma.notification.findMany({
    where: {
      userId,
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              {
                createdAt: new Date(cursor.createdAt),
                id: { lt: cursor.id },
              },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });

  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false },
  });

  return { items: rows, unreadCount };
}

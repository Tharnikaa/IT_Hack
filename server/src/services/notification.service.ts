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
  },
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  const admins = await client.user.findMany({
    where: { role: UserRole.ADMIN, isActive: true },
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

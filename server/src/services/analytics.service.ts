import { prisma } from '../config/db';
import { campusTodayPlusDays, dateStrToPgDate, getCampusNow } from '../utils/time';
import { computeRoomAvailability } from './availability.service';

export async function getAnalyticsOverview() {
  const campusNow = getCampusNow();
  const todayPgDate = dateStrToPgDate(campusNow.dateStr);

  const [classrooms, todayBookings, issueCounts, categoryGroups, priorityGroups, staffCount] =
    await Promise.all([
      prisma.classroom.findMany({
        where: { deletedAt: null, floor: { deletedAt: null, building: { deletedAt: null } } },
        select: { id: true, status: true },
      }),
      prisma.booking.findMany({
        where: { bookingDate: todayPgDate, status: 'CONFIRMED' },
        select: { id: true, classroomId: true, title: true, startTime: true, endTime: true },
      }),
      prisma.maintenanceIssue.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.maintenanceIssue.groupBy({
        by: ['category'],
        where: { status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED'] } },
        _count: { _all: true },
      }),
      prisma.maintenanceIssue.groupBy({
        by: ['priority'],
        _count: { _all: true },
      }),
      prisma.maintenanceStaff.count({
        where: { isAvailable: true, user: { isActive: true } },
      }),
    ]);

  const bookingsByRoom = new Map<string, typeof todayBookings>();
  for (const b of todayBookings) {
    const arr = bookingsByRoom.get(b.classroomId) ?? [];
    arr.push(b);
    bookingsByRoom.set(b.classroomId, arr);
  }

  let availableRooms = 0;
  let occupiedRooms = 0;
  let reservedRooms = 0;
  let maintenanceRooms = 0;

  for (const room of classrooms) {
    const avail = computeRoomAvailability(room.status, bookingsByRoom.get(room.id) ?? []);
    if (avail.computedStatus === 'AVAILABLE') availableRooms++;
    else if (avail.computedStatus === 'OCCUPIED') occupiedRooms++;
    else if (avail.computedStatus === 'RESERVED') reservedRooms++;
    else maintenanceRooms++;
  }

  const statusMap: Record<string, number> = {};
  let totalIssues = 0;
  for (const g of issueCounts) {
    statusMap[g.status] = g._count._all;
    totalIssues += g._count._all;
  }

  return {
    rooms: {
      total: classrooms.length,
      available: availableRooms,
      occupied: occupiedRooms,
      reserved: reservedRooms,
      underMaintenance: maintenanceRooms,
    },
    issues: {
      total: totalIssues,
      pending: statusMap.PENDING ?? 0,
      assigned: statusMap.ASSIGNED ?? 0,
      inProgress: statusMap.IN_PROGRESS ?? 0,
      onHold: statusMap.ON_HOLD ?? 0,
      resolved: statusMap.RESOLVED ?? 0,
      closed: statusMap.CLOSED ?? 0,
      rejected: statusMap.REJECTED ?? 0,
    },
    issuesByCategory: categoryGroups.map((g) => ({
      category: g.category,
      count: g._count._all,
    })),
    issuesByPriority: priorityGroups.map((g) => ({
      priority: g.priority,
      count: g._count._all,
    })),
    activeStaffCount: staffCount,
  };
}

export async function getUtilizationAnalytics(fromDate?: string, toDate?: string) {
  const from = fromDate ?? campusTodayPlusDays(-6);
  const to = toDate ?? getCampusNow().dateStr;
  const operatingHours = 14; // 07:00 to 21:00

  const rows = await prisma.$queryRaw<
    Array<{
      classroom_id: string;
      room_code: string;
      building_code: string;
      booked_hours: number;
      available_hours: number;
    }>
  >`
    WITH days AS (
      SELECT d::date AS d
      FROM generate_series(${from}::date, ${to}::date, interval '1 day') d
      WHERE EXTRACT(ISODOW FROM d) <> 7
    )
    SELECT c.id AS classroom_id,
           c.room_code,
           bld.code AS building_code,
           COALESCE(SUM(EXTRACT(EPOCH FROM (b.end_time - b.start_time)) / 3600.0), 0)::float AS booked_hours,
           GREATEST(1, (SELECT COUNT(*) FROM days)) * ${operatingHours}::float AS available_hours
    FROM classrooms c
    JOIN floors f ON f.id = c.floor_id AND f.deleted_at IS NULL
    JOIN buildings bld ON bld.id = f.building_id AND bld.deleted_at IS NULL
    LEFT JOIN days ON TRUE
    LEFT JOIN bookings b
      ON b.classroom_id = c.id
      AND b.booking_date = days.d
      AND b.status IN ('CONFIRMED', 'COMPLETED')
    WHERE c.deleted_at IS NULL
    GROUP BY c.id, c.room_code, bld.code
    ORDER BY c.room_code ASC
  `;

  return {
    from,
    to,
    rooms: rows.map((r) => ({
      classroomId: r.classroom_id,
      roomCode: r.room_code,
      buildingCode: r.building_code,
      bookedHours: Number(r.booked_hours.toFixed(2)),
      availableHours: Number(r.available_hours.toFixed(2)),
      utilizationPercent: Number(((r.booked_hours / r.available_hours) * 100).toFixed(1)),
    })),
  };
}

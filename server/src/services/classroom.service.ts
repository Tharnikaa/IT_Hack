import { RoomType } from '@prisma/client';
import { ALGO } from '../config/algorithms';
import { prisma } from '../config/db';
import { dateStrToPgDate, getCampusNow, pgTimeToHHmm, timeToMinutes } from '../utils/time';
import { computeRoomAvailability } from './availability.service';

export interface ClassroomSearchParams {
  minCapacity?: number;
  buildingId?: string;
  floorId?: string;
  roomType?: RoomType;
  date?: string;
  startTime?: string;
  endTime?: string;
  facilities?: string[]; // required facility IDs
  preferredFacilities?: string[]; // optional facility IDs for ranking
  availableOnly?: boolean;
  preferredBuildingId?: string;
  preferredFloorNumber?: number;
}

export async function searchClassrooms(params: ClassroomSearchParams) {
  const campusNow = getCampusNow();
  const targetDate = params.date ?? campusNow.dateStr;
  const pgDate = dateStrToPgDate(targetDate);

  const rooms = await prisma.classroom.findMany({
    where: {
      deletedAt: null,
      floor: { deletedAt: null, building: { deletedAt: null } },
      ...(params.minCapacity ? { seatingCapacity: { gte: params.minCapacity } } : {}),
      ...(params.floorId ? { floorId: params.floorId } : {}),
      ...(params.buildingId ? { floor: { buildingId: params.buildingId, deletedAt: null } } : {}),
      ...(params.roomType ? { roomType: params.roomType } : {}),
    },
    include: {
      floor: {
        include: {
          building: true,
        },
      },
      facilities: {
        include: {
          facility: true,
        },
      },
      bookings: {
        where: {
          bookingDate: pgDate,
          status: 'CONFIRMED',
        },
        include: {
          user: { select: { fullName: true } },
        },
        orderBy: { startTime: 'asc' },
      },
    },
  });

  const requiredIds = params.facilities ?? [];
  const preferredIds = params.preferredFacilities ?? [];
  const slot =
    params.date && params.startTime && params.endTime
      ? { startTime: params.startTime, endTime: params.endTime }
      : undefined;
  const isDayPreview = Boolean(params.date && !slot && params.date !== campusNow.dateStr);

  const attendees = params.minCapacity ?? 1;

  const filtered = rooms
    .filter((room) => {
      if (requiredIds.length === 0) return true;
      const operationalSet = new Set(
        room.facilities.filter((cf) => cf.isOperational).map((cf) => cf.facilityId)
      );
      return requiredIds.every((id) => operationalSet.has(id));
    })
    .map((room) => {
      const avail = computeRoomAvailability(
        room.status,
        room.bookings.map((b) => ({
          id: b.id,
          title: b.title,
          startTime: b.startTime,
          endTime: b.endTime,
          userName: b.user.fullName,
        })),
        { slot, isDayPreview }
      );

      // Weighted best-fit score (algo.md §4.2)
      const capacityFit = Math.min(1, attendees / Math.max(1, room.seatingCapacity));
      const operationalSet = new Set(
        room.facilities.filter((cf) => cf.isOperational).map((cf) => cf.facilityId)
      );
      const optionalFacilityMatch =
        preferredIds.length === 0
          ? 1
          : preferredIds.filter((id) => operationalSet.has(id)).length / preferredIds.length;

      let proximity = 1;
      if (params.preferredBuildingId) {
        if (room.floor.buildingId !== params.preferredBuildingId) {
          proximity = 0;
        } else if (typeof params.preferredFloorNumber === 'number') {
          const floorsApart = Math.abs(room.floor.floorNumber - params.preferredFloorNumber);
          proximity = Math.max(0, 1 - ALGO.roomRank.floorPenalty * floorsApart);
        }
      }

      const score =
        ALGO.roomRank.capacity * capacityFit +
        ALGO.roomRank.facilities * optionalFacilityMatch +
        ALGO.roomRank.proximity * proximity;

      return {
        id: room.id,
        roomCode: room.roomCode,
        roomNumber: room.roomNumber,
        floorId: room.floorId,
        floorNumber: room.floor.floorNumber,
        floorName: room.floor.floorName,
        buildingId: room.floor.buildingId,
        buildingName: room.floor.building.name,
        buildingCode: room.floor.building.code,
        departmentCode: room.departmentCode,
        isSharedComplex: room.isSharedComplex,
        seatingCapacity: room.seatingCapacity,
        roomType: room.roomType,
        status: room.status,
        maintenanceSource: room.maintenanceSource,
        maintenanceUntil: room.maintenanceUntil,
        photoUrls: room.photoUrls,
        mapX: room.mapX,
        mapY: room.mapY,
        mapWidth: room.mapWidth,
        mapHeight: room.mapHeight,
        facilities: room.facilities.map((cf) => ({
          id: cf.id,
          facilityId: cf.facilityId,
          name: cf.facility.name,
          icon: cf.facility.icon,
          quantity: cf.quantity,
          isOperational: cf.isOperational,
        })),
        computedStatus: avail.computedStatus,
        activeBooking: avail.activeBooking,
        nextBooking: avail.nextBooking,
        fitScore: Number(score.toFixed(4)),
      };
    })
    .filter((r) => (params.availableOnly ? r.computedStatus === 'AVAILABLE' : true))
    .sort((a, b) => b.fitScore - a.fitScore || a.roomCode.localeCompare(b.roomCode));

  return filtered;
}

export async function getFloorMap(
  floorId: string,
  query?: { date?: string; startTime?: string; endTime?: string }
) {
  const floor = await prisma.floor.findFirst({
    where: { id: floorId, deletedAt: null, building: { deletedAt: null } },
    include: { building: true },
  });
  if (!floor) return null;

  const campusNow = getCampusNow();
  const targetDate = query?.date ?? campusNow.dateStr;
  const pgDate = dateStrToPgDate(targetDate);
  const slot =
    query?.date && query?.startTime && query?.endTime
      ? { startTime: query.startTime, endTime: query.endTime }
      : undefined;
  const isDayPreview = Boolean(query?.date && !slot && targetDate !== campusNow.dateStr);

  const rooms = await prisma.classroom.findMany({
    where: { floorId, deletedAt: null },
    include: {
      facilities: { include: { facility: true } },
      bookings: {
        where: { bookingDate: pgDate, status: 'CONFIRMED' },
        include: { user: { select: { fullName: true } } },
        orderBy: { startTime: 'asc' },
      },
    },
    orderBy: { roomNumber: 'asc' },
  });

  return {
    floor: {
      id: floor.id,
      buildingId: floor.buildingId,
      buildingName: floor.building.name,
      buildingCode: floor.building.code,
      floorNumber: floor.floorNumber,
      floorName: floor.floorName,
      layoutWidth: floor.layoutWidth,
      layoutHeight: floor.layoutHeight,
      layoutJson: floor.layoutJson,
    },
    mode: slot ? 'SLOT_PREVIEW' : 'LIVE',
    date: targetDate,
    rooms: rooms.map((room) => {
      const avail = computeRoomAvailability(
        room.status,
        room.bookings.map((b) => ({
          id: b.id,
          title: b.title,
          startTime: b.startTime,
          endTime: b.endTime,
          userName: b.user.fullName,
        })),
        { slot, isDayPreview }
      );

      return {
        id: room.id,
        roomCode: room.roomCode,
        roomNumber: room.roomNumber,
        departmentCode: room.departmentCode,
        isSharedComplex: room.isSharedComplex,
        seatingCapacity: room.seatingCapacity,
        roomType: room.roomType,
        status: room.status,
        computedStatus: avail.computedStatus,
        activeBooking: avail.activeBooking,
        nextBooking: avail.nextBooking,
        mapX: room.mapX,
        mapY: room.mapY,
        mapWidth: room.mapWidth,
        mapHeight: room.mapHeight,
        photoUrls: room.photoUrls,
        facilities: room.facilities.map((cf) => ({
          id: cf.id,
          facilityId: cf.facilityId,
          name: cf.facility.name,
          icon: cf.facility.icon,
          quantity: cf.quantity,
          isOperational: cf.isOperational,
        })),
      };
    }),
  };
}

export async function getClassroomSchedule(classroomId: string, dateStr?: string) {
  const targetDate = dateStr ?? getCampusNow().dateStr;
  const bookings = await prisma.booking.findMany({
    where: {
      classroomId,
      bookingDate: dateStrToPgDate(targetDate),
      status: { in: ['CONFIRMED', 'COMPLETED'] },
    },
    include: {
      user: { select: { fullName: true, department: true } },
    },
    orderBy: { startTime: 'asc' },
  });

  return {
    date: targetDate,
    bookings: bookings.map((b) => ({
      id: b.id,
      title: b.title,
      purpose: b.purpose,
      startTime: pgTimeToHHmm(b.startTime),
      endTime: pgTimeToHHmm(b.endTime),
      startMinutes: timeToMinutes(pgTimeToHHmm(b.startTime)),
      endMinutes: timeToMinutes(pgTimeToHHmm(b.endTime)),
      status: b.status,
      bookedBy: b.user.fullName,
      department: b.user.department,
    })),
  };
}

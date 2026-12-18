export type ALHCFloorNumber = 0 | 1 | 2 | 3;

export type ALHCStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';

export interface ALHCScheduleSlot {
  id: string;
  timeRange: string;
  startTime: string;
  endTime: string;
  title: string;
  instructor: string;
  status: 'occupied' | 'reserved';
}

export interface ALHCClassroom {
  id: string;
  roomNumber: string;
  floor: ALHCFloorNumber;
  capacity: 80;
  facilities: string[];
  status: ALHCStatus;
  position: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  door: {
    side: 'top' | 'bottom' | 'left' | 'right';
    offset: number;
  };
  demoSchedule: ALHCScheduleSlot[];
  nextAvailableSlot?: string;
}

export interface ALHCFloorMeta {
  floor: ALHCFloorNumber;
  label: string;
  shortLabel: string;
}

export const ALHC_FLOORS: ALHCFloorMeta[] = [
  { floor: 0, label: 'Ground Floor', shortLabel: 'G' },
  { floor: 1, label: 'First Floor', shortLabel: '1' },
  { floor: 2, label: 'Second Floor', shortLabel: '2' },
  { floor: 3, label: 'Third Floor', shortLabel: '3' },
];

export const ALHC_BLUEPRINT_WIDTH = 960;
export const ALHC_BLUEPRINT_HEIGHT = 600;

/**
 * Modular spatial template for 7 classrooms arranged around a central horizontal corridor:
 * North wing: Rooms 01, 02, 03
 * Central corridor flanks: Room 04 (West), Room 05 (East)
 * South wing: Rooms 06, 07 flanking the Main Entrance
 */
const ROOM_LAYOUT_TEMPLATE: Array<{
  index: number;
  position: { x: number; y: number; width: number; height: number };
  door: { side: 'top' | 'bottom' | 'left' | 'right'; offset: number };
}> = [
  // North Wing: 01, 02, 03
  { index: 1, position: { x: 80, y: 64, width: 240, height: 145 }, door: { side: 'bottom', offset: 120 } },
  { index: 2, position: { x: 360, y: 64, width: 240, height: 145 }, door: { side: 'bottom', offset: 120 } },
  { index: 3, position: { x: 640, y: 64, width: 240, height: 145 }, door: { side: 'bottom', offset: 120 } },
  // Central Corridor Flanks: 04 (West), 05 (East)
  { index: 4, position: { x: 80, y: 235, width: 175, height: 130 }, door: { side: 'right', offset: 65 } },
  { index: 5, position: { x: 705, y: 235, width: 175, height: 130 }, door: { side: 'left', offset: 65 } },
  // South Wing: 06, 07
  { index: 6, position: { x: 160, y: 392, width: 260, height: 145 }, door: { side: 'top', offset: 130 } },
  { index: 7, position: { x: 540, y: 392, width: 260, height: 145 }, door: { side: 'top', offset: 130 } },
];

// Demonstration availability statuses per floor (clearly separated from live backend data)
const DEMO_STATUS_MATRIX: Record<ALHCFloorNumber, ALHCStatus[]> = {
  0: ['occupied', 'available', 'reserved', 'available', 'occupied', 'maintenance', 'available'],
  1: ['available', 'occupied', 'occupied', 'reserved', 'available', 'available', 'reserved'],
  2: ['reserved', 'available', 'available', 'occupied', 'maintenance', 'occupied', 'available'],
  3: ['available', 'reserved', 'available', 'available', 'occupied', 'reserved', 'available'],
};

function buildDemoSchedule(roomNumber: string, status: ALHCStatus): {
  demoSchedule: ALHCScheduleSlot[];
  nextAvailableSlot?: string;
} {
  if (status === 'maintenance') {
    return {
      demoSchedule: [],
      nextAvailableSlot: 'Unavailable (Under Maintenance)',
    };
  }
  if (status === 'occupied') {
    return {
      demoSchedule: [
        {
          id: `${roomNumber}-s1`,
          timeRange: '09:30 – 11:30',
          startTime: '09:30',
          endTime: '11:30',
          title: 'Core Engineering Lecture (Demo)',
          instructor: 'Department Faculty',
          status: 'occupied',
        },
        {
          id: `${roomNumber}-s2`,
          timeRange: '14:00 – 15:30',
          startTime: '14:00',
          endTime: '15:30',
          title: 'Tutorial Session (Demo)',
          instructor: 'Department Faculty',
          status: 'reserved',
        },
      ],
      nextAvailableSlot: '11:30 – 14:00',
    };
  }
  if (status === 'reserved') {
    return {
      demoSchedule: [
        {
          id: `${roomNumber}-s1`,
          timeRange: '13:30 – 15:30',
          startTime: '13:30',
          endTime: '15:30',
          title: 'Reserved Seminar Block (Demo)',
          instructor: 'Department Faculty',
          status: 'reserved',
        },
      ],
      nextAvailableSlot: '10:30 – 13:30',
    };
  }
  return {
    demoSchedule: [
      {
        id: `${roomNumber}-s1`,
        timeRange: '15:30 – 17:00',
        startTime: '15:30',
        endTime: '17:00',
        title: 'Evening Elective Session (Demo)',
        instructor: 'Department Faculty',
        status: 'reserved',
      },
    ],
    nextAvailableSlot: 'Available Now (until 15:30)',
  };
}

export const ALHC_CLASSROOMS: ALHCClassroom[] = ([0, 1, 2, 3] as ALHCFloorNumber[]).flatMap(
  (floor) =>
    ROOM_LAYOUT_TEMPLATE.map((tpl, idx) => {
      const numSuffix = `0${tpl.index}`;
      const roomNumber = `ALHC-${floor}${numSuffix}`;
      const status = DEMO_STATUS_MATRIX[floor][idx];
      const { demoSchedule, nextAvailableSlot } = buildDemoSchedule(roomNumber, status);

      return {
        id: roomNumber.toLowerCase(),
        roomNumber,
        floor,
        capacity: 80,
        facilities: ['Smart Board', 'Black Board'],
        status,
        position: { ...tpl.position },
        door: { ...tpl.door },
        demoSchedule,
        nextAvailableSlot,
      };
    })
);

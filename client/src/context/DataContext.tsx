import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, ApiError, getAuthToken } from '../api/client';
import { useAuth } from './AuthContext';
import {
  Booking,
  BookingAlternatives,
  Building,
  Classroom,
  DepartmentCode,
  Floor,
  IssueCategory,
  IssueLocationType,
  IssuePriority,
  IssueStatus,
  LiveRoomStatus,
  MaintenanceIssue,
  MaintenanceStaff,
  NotificationItem,
  User,
  UserRole,
} from '../types';
import { getOffsetDateStr, getTodayDateStr } from '../utils/date';

export interface CreateBookingResult {
  ok: boolean;
  error?: string;
  booking?: Booking;
  alternatives?: BookingAlternatives;
}

export interface CreateIssueResult {
  ok: boolean;
  error?: string;
  issue?: MaintenanceIssue;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

interface DataContextValue {
  buildings: Building[];
  floors: Floor[];
  classrooms: Classroom[];
  bookings: Booking[];
  issues: MaintenanceIssue[];
  staff: MaintenanceStaff[];
  users: User[];
  notifications: NotificationItem[];
  loading: boolean;
  dataError: string | null;

  getLiveRoomStatus: (
    classroom: Classroom,
    date?: string,
    startTime?: string,
    endTime?: string
  ) => LiveRoomStatus;
  checkBookingConflict: (
    classroomId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeBookingId?: string
  ) => Booking | null;
  createBooking: (
    input: Omit<Booking, 'id' | 'status' | 'createdAt'> & { userDepartmentCode?: DepartmentCode }
  ) => Promise<CreateBookingResult>;
  updateBookingStatus: (
    bookingId: string,
    status: Booking['status'],
    reason?: string
  ) => Promise<ActionResult>;

  addClassroom: (room: Omit<Classroom, 'id'>) => void;
  updateClassroom: (id: string, updates: Partial<Classroom>) => void;
  toggleClassroomMaintenance: (id: string) => Promise<ActionResult>;

  addBuilding: (b: Omit<Building, 'id' | 'totalFloors'>) => void;
  addFloor: (f: Omit<Floor, 'id'>) => void;

  createIssue: (input: {
    reportedById: string;
    reportedByName: string;
    reporterRole?: UserRole;
    reporterDepartmentCode?: DepartmentCode;
    buildingId: string;
    floorId?: string;
    classroomId?: string;
    locationType: IssueLocationType;
    locationDescription: string;
    category: IssueCategory;
    aiPredictedCategory?: IssueCategory;
    aiConfidence?: number;
    aiSummary?: string;
    isSafetyHazard: boolean;
    makesRoomUnusable: boolean;
    description: string;
    images: string[];
  }) => Promise<CreateIssueResult>;
  reviewSpamIssue: (
    issueId: string,
    verdict: 'NOT_SPAM' | 'SPAM',
    reviewerName: string
  ) => Promise<void>;
  appealSpamIssue: (issueId: string, reason?: string) => Promise<void>;
  toggleUserReportingBlock: (userId: string, block: boolean) => Promise<void>;
  assignStaffToIssue: (
    issueId: string,
    staffId: string,
    assignedBy: string
  ) => Promise<ActionResult>;
  updateIssueStatus: (
    issueId: string,
    status: IssueStatus,
    changedBy: string,
    note: string,
    repairImages?: string[]
  ) => Promise<ActionResult>;

  toggleUserActive: (userId: string) => void;
  changeUserRole: (userId: string, role: User['role']) => void;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

function timesOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 < e2 && e1 > s2;
}

const CATEGORY_SPECIALTY_KEYWORDS: Record<IssueCategory, string[]> = {
  PROJECTOR_SMART_BOARD: ['electrical', 'av'],
  ELECTRICAL: ['electrical', 'av'],
  INTERNET_NETWORK: ['electrical', 'av', 'network'],
  PLUMBING: ['plumbing', 'hvac'],
  AIR_CONDITIONING: ['hvac', 'plumbing'],
  FURNITURE_SHORTAGE: ['carpentry', 'general'],
  FURNITURE_DEFECT: ['carpentry', 'general'],
  CLEANING: ['carpentry', 'general', 'cleaning'],
  OTHER: ['carpentry', 'general'],
};

export function doesIssueMatchStaffSpecialty(
  issue: Pick<MaintenanceIssue, 'category' | 'aiPredictedCategory'>,
  staffProfile?: Pick<MaintenanceStaff, 'specialty' | 'specializations'>
): boolean {
  if (!staffProfile) return false;
  const detectedCategory = issue.aiPredictedCategory || issue.category;
  if (
    Array.isArray(staffProfile.specializations) &&
    staffProfile.specializations.length > 0 &&
    staffProfile.specializations.includes(detectedCategory)
  ) {
    return true;
  }
  const keywords = CATEGORY_SPECIALTY_KEYWORDS[detectedCategory] || ['general'];
  const specialty = staffProfile.specialty.toLowerCase();
  return keywords.some((kw) => specialty.includes(kw));
}

export function isTaskForStaff(
  issue: MaintenanceIssue,
  staffProfile?: MaintenanceStaff
): boolean {
  if (!staffProfile) return false;
  if (!doesIssueMatchStaffSpecialty(issue, staffProfile)) {
    return false;
  }
  if (issue.assignedStaffId) {
    return issue.assignedStaffId === staffProfile.id;
  }
  return true;
}

export function getVisibleNotifications(
  notifications: NotificationItem[],
  user: Pick<User, 'id' | 'role' | 'departmentCode'> | null
): NotificationItem[] {
  if (!user) return [];
  return notifications.filter((n) => {
    if (user.role === 'FACULTY') {
      return n.isClassroomAllocated === true && (!n.targetUserId || n.targetUserId === user.id);
    }
    if (user.role === 'STUDENT') {
      const isMyClassroomAllocated =
        n.isClassroomAllocated === true && (!n.targetUserId || n.targetUserId === user.id);
      const isMyReportedIssue =
        n.isReportedIssue === true && n.reportedById === user.id;
      if (!isMyClassroomAllocated && !isMyReportedIssue) {
        return false;
      }
    }
    if (user.role === 'MAINTENANCE_STAFF') {
      return n.isNewRepair === true && (!n.targetUserId || n.targetUserId === user.id);
    }
    if (n.isNewRepair) {
      return false;
    }
    if (user.role !== 'DEAN' && user.departmentCode && n.departmentCode) {
      return n.departmentCode === user.departmentCode;
    }
    return true;
  });
}

function mapApiBooking(b: Record<string, unknown>, fallbackUser?: User | null): Booking {
  const rawRole = b.userRole ?? fallbackUser?.role ?? 'FACULTY';
  return {
    id: String(b.id),
    classroomId: String(b.classroomId),
    userId: String(b.userId || fallbackUser?.id || ''),
    userName: String(b.userName || fallbackUser?.fullName || 'User'),
    userRole: (rawRole === 'ADMIN' ? 'DEAN' : rawRole) as UserRole,
    title: String(b.title || ''),
    purpose: String(b.purpose || ''),
    expectedAttendees: Number(b.expectedAttendees ?? 30),
    bookingDate: String(b.bookingDate).slice(0, 10),
    startTime: String(b.startTime),
    endTime: String(b.endTime),
    status: (b.status as Booking['status']) || 'CONFIRMED',
    rejectionReason: b.rejectionReason ? String(b.rejectionReason) : undefined,
    createdAt: String(b.createdAt || new Date().toISOString()),
  };
}

function mapApiIssue(i: Record<string, unknown>, fallbackUser?: User | null): MaintenanceIssue {
  const buildingObj = i.building as Record<string, unknown> | undefined;
  const classroomObj = i.classroom as Record<string, unknown> | undefined;
  const createdAt = String(i.createdAt || new Date().toISOString());
  return {
    id: String(i.id),
    complaintId: String(i.complaintId),
    reportedById: String(i.reportedBy || fallbackUser?.id || ''),
    reportedByName: String(i.reporterName || fallbackUser?.fullName || 'Reporter'),
    reporterRole: fallbackUser?.role || 'STUDENT',
    reporterDepartmentCode: i.reporterDepartmentCode
      ? (String(i.reporterDepartmentCode) as DepartmentCode)
      : fallbackUser?.departmentCode,
    buildingId: String(i.buildingId || buildingObj?.id || ''),
    floorId: i.floorId ? String(i.floorId) : undefined,
    classroomId: i.classroomId ? String(i.classroomId) : undefined,
    locationType: (i.locationType as IssueLocationType) || 'CLASSROOM',
    locationDescription: String(
      i.locationDescription ||
        classroomObj?.roomCode ||
        i.roomCode ||
        buildingObj?.name ||
        i.buildingName ||
        ''
    ),
    category: (i.category as IssueCategory) || 'OTHER',
    aiPredictedCategory: i.aiPredictedCategory
      ? (String(i.aiPredictedCategory) as IssueCategory)
      : undefined,
    priority: (i.priority as IssuePriority) || 'MEDIUM',
    isSafetyHazard: Boolean(i.isSafetyHazard),
    makesRoomUnusable: Boolean(i.makesRoomUnusable),
    status: (i.status as IssueStatus) || 'PENDING',
    assignedStaffId: i.assignedStaffId ? String(i.assignedStaffId) : undefined,
    assignedStaffName: i.assignedStaffName ? String(i.assignedStaffName) : undefined,
    routedToHodId: i.routedToHodId ? String(i.routedToHodId) : undefined,
    routedToHodName: i.routedToHodName ? String(i.routedToHodName) : undefined,
    description: String(i.description || ''),
    images: [],
    repairImages: [],
    history: [
      {
        id: `h-init-${String(i.id)}`,
        status: (i.status as IssueStatus) || 'PENDING',
        changedBy: String(i.reporterName || fallbackUser?.fullName || 'System'),
        note: 'Complaint logged on server.',
        timestamp: createdAt,
      },
    ],
    createdAt,
    updatedAt: String(i.updatedAt || createdAt),
  };
}

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [issues, setIssues] = useState<MaintenanceIssue[]>([]);
  const [staff, setStaff] = useState<MaintenanceStaff[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !getAuthToken()) {
      setBuildings([]);
      setFloors([]);
      setClassrooms([]);
      setBookings([]);
      setIssues([]);
      setStaff([]);
      setUsers([]);
      setNotifications([]);
      setDataError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setDataError(null);

    const loadAll = async () => {
      try {
        const requests: Array<Promise<void>> = [
          api.getBuildings().then((res) => {
            if (cancelled) return;
            const rawBuildings = res.buildings as Array<Record<string, unknown>>;
            if (!Array.isArray(rawBuildings)) return;
            const mappedBuildings: Building[] = [];
            const mappedFloors: Floor[] = [];
            for (const b of rawBuildings) {
              const floorsArr = (b.floors as Array<Record<string, unknown>>) || [];
              mappedBuildings.push({
                id: String(b.id),
                name: String(b.name),
                code: String(b.code),
                blockName: b.blockName ? String(b.blockName) : undefined,
                description: b.description ? String(b.description) : '',
                totalFloors: floorsArr.length,
              });
              for (const f of floorsArr) {
                mappedFloors.push({
                  id: String(f.id),
                  buildingId: String(b.id),
                  floorNumber: Number(f.floorNumber ?? 1),
                  floorName: String(f.floorName ?? `Floor ${f.floorNumber ?? 1}`),
                });
              }
            }
            setBuildings(mappedBuildings);
            setFloors(mappedFloors);
          }),
          api.searchClassrooms({}).then((res) => {
            if (cancelled) return;
            const rawRooms = res.classrooms as Array<Record<string, unknown>>;
            if (!Array.isArray(rawRooms)) return;
            const mapped: Classroom[] = rawRooms.map((r) => ({
              id: String(r.id),
              roomCode: String(r.roomCode),
              roomNumber: String(r.roomNumber),
              name: String(r.roomCode),
              floorId: String(r.floorId),
              buildingId: String(r.buildingId),
              departmentCode: r.departmentCode ? (String(r.departmentCode) as DepartmentCode) : undefined,
              isSharedComplex: Boolean(r.isSharedComplex),
              seatingCapacity: Number(r.seatingCapacity ?? 60),
              roomType: (r.roomType as Classroom['roomType']) || 'LECTURE_HALL',
              status: (r.status as Classroom['status']) || 'ACTIVE',
              maintenanceSource: (r.maintenanceSource as Classroom['maintenanceSource']) ?? null,
              maintenanceUntil: r.maintenanceUntil ? String(r.maintenanceUntil).slice(0, 10) : null,
              facilities: Array.isArray(r.facilities)
                ? (r.facilities as Array<Record<string, unknown>>).map((f) => ({
                    id: String(f.id || f.facilityId),
                    name: String(f.name || 'Facility'),
                    icon: String(f.icon || 'Sparkles'),
                    quantity: Number(f.quantity ?? 1),
                    isOperational: f.isOperational !== false,
                  }))
                : [],
              mapPosition: { row: 1, col: 1 },
            }));
            setClassrooms(mapped);
          }),
          api.getBookings().then((res) => {
            if (cancelled) return;
            const rawBookings = res.bookings as Array<Record<string, unknown>>;
            if (!Array.isArray(rawBookings)) return;
            setBookings(rawBookings.map((b) => mapApiBooking(b)));
          }),
          api.getIssues().then((res) => {
            if (cancelled) return;
            const rawIssues = res.issues as Array<Record<string, unknown>>;
            if (!Array.isArray(rawIssues)) return;
            setIssues(rawIssues.map((i) => mapApiIssue(i)));
          }),
          api.getNotifications().then((res) => {
            if (cancelled) return;
            if (Array.isArray(res.items)) {
              const mapped: NotificationItem[] = res.items.map((raw) => {
                const r = raw as Record<string, unknown>;
                const type = String(r.type || '');
                return {
                  id: String(r.id),
                  title: String(r.title || ''),
                  message: String(r.message || ''),
                  type: type.includes('BOOKING')
                    ? 'BOOKING'
                    : type.includes('ISSUE') || type.includes('ASSIGNMENT')
                    ? 'MAINTENANCE'
                    : 'SYSTEM',
                  isRead: Boolean(r.isRead),
                  createdAt: String(r.createdAt || new Date().toISOString()),
                  targetUserId: user.id,
                  isClassroomAllocated: type === 'BOOKING_CONFIRMED',
                  isNewRepair: type === 'ISSUE_ASSIGNED',
                  isReportedIssue: type.startsWith('ISSUE_'),
                  reportedById: user.id,
                };
              });
              setNotifications(mapped);
            }
          }),
        ];

        if (user.role === 'DEAN' || user.role === 'HOD' || user.role === 'MAINTENANCE_STAFF') {
          requests.push(
            api.getStaff().then((res) => {
              if (cancelled) return;
              const rawStaff = res.staff as Array<Record<string, unknown>>;
              if (!Array.isArray(rawStaff)) return;
              const mapped: MaintenanceStaff[] = rawStaff.map((s) => ({
                id: String(s.id),
                userId: String(s.userId),
                fullName: String(s.fullName),
                email: String(s.email),
                phone: String(s.phone || ''),
                specialty:
                  Array.isArray(s.specializations) && s.specializations.length > 0
                    ? String(s.specializations[0])
                    : 'General',
                specializations: Array.isArray(s.specializations)
                  ? (s.specializations as IssueCategory[])
                  : [],
                isAvailable: Boolean(s.isAvailable),
                activeTasks: Number(s.activeTasks ?? 0),
                maxCapacity: Number(s.maxActiveTasks ?? 5),
                completedThisMonth: 0,
                avgResolutionHours: 4,
              }));
              setStaff(mapped);
            })
          );
        }

        if (user.role === 'DEAN' || user.role === 'HOD') {
          requests.push(
            api.getUsers().then((res) => {
              if (cancelled) return;
              const rawUsers = res.users as Array<Record<string, unknown>>;
              if (!Array.isArray(rawUsers)) return;
              const mapped: User[] = rawUsers.map((u) => {
                const fullName = String(u.fullName || 'User');
                const rawRole = String(u.role || 'STUDENT');
                return {
                  id: String(u.id),
                  fullName,
                  username: u.username ? String(u.username) : undefined,
                  regNumber: u.regNumber ? String(u.regNumber) : undefined,
                  email: String(u.email || ''),
                  role: (rawRole === 'ADMIN' ? 'DEAN' : rawRole) as UserRole,
                  department: u.department ? String(u.department) : undefined,
                  departmentCode: u.departmentCode
                    ? (String(u.departmentCode) as DepartmentCode)
                    : undefined,
                  phone: u.phone ? String(u.phone) : undefined,
                  isActive: u.isActive !== false,
                  avatarInitials:
                    fullName
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase()
                      .slice(0, 2) || 'U',
                  createdAt: String(u.createdAt || new Date().toISOString()),
                };
              });
              setUsers(mapped);
            })
          );
        }

        await Promise.all(requests);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof ApiError
              ? err.message
              : 'Failed to load campus data from server.';
          setDataError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const pushNotification = (n: Omit<NotificationItem, 'id' | 'isRead' | 'createdAt'>) => {
    setNotifications((prev) => [
      {
        ...n,
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isRead: false,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const getLiveRoomStatus = (
    classroom: Classroom,
    date: string = getTodayDateStr(),
    startTime: string = '10:30',
    endTime: string = '11:30'
  ): LiveRoomStatus => {
    if (classroom.status === 'UNDER_MAINTENANCE') return 'UNDER_MAINTENANCE';
    const matching = bookings.filter(
      (b) =>
        b.classroomId === classroom.id &&
        b.bookingDate === date &&
        (b.status === 'CONFIRMED' || b.status === 'PENDING_APPROVAL') &&
        timesOverlap(startTime, endTime, b.startTime, b.endTime)
    );
    if (matching.some((b) => b.status === 'CONFIRMED')) return 'OCCUPIED';
    if (matching.some((b) => b.status === 'PENDING_APPROVAL')) return 'RESERVED';
    const laterToday = bookings.some(
      (b) =>
        b.classroomId === classroom.id &&
        b.bookingDate === date &&
        b.status === 'CONFIRMED' &&
        b.startTime >= endTime
    );
    if (laterToday) return 'RESERVED';
    return 'AVAILABLE';
  };

  const checkBookingConflict = (
    classroomId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeBookingId?: string
  ): Booking | null => {
    return (
      bookings.find(
        (b) =>
          b.id !== excludeBookingId &&
          b.classroomId === classroomId &&
          b.bookingDate === date &&
          b.status === 'CONFIRMED' &&
          timesOverlap(startTime, endTime, b.startTime, b.endTime)
      ) || null
    );
  };

  const createBooking: DataContextValue['createBooking'] = async (input) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required. Please sign in.' };
    }

    const room = classrooms.find((c) => c.id === input.classroomId);
    if (!room) return { ok: false, error: 'Selected classroom not found.' };

    // Enforce Faculty/HOD booking scope: own department classrooms or shared ALHC complex
    if (input.userRole === 'FACULTY' || input.userRole === 'HOD') {
      const isAlhc = room.isSharedComplex || room.buildingId === 'b-alhc';
      const isOwnDept = Boolean(
        input.userDepartmentCode && room.departmentCode === input.userDepartmentCode
      );
      if (!isAlhc && !isOwnDept) {
        return {
          ok: false,
          error: `Restricted: ${input.userDepartmentCode || 'Your'} faculty can only book ${input.userDepartmentCode || 'their own'} department classrooms or ALHC rooms (not ${room.departmentCode || 'other'} department rooms).`,
        };
      }
    }

    if (input.startTime >= input.endTime) {
      return { ok: false, error: 'End time must be after start time.' };
    }

    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `bk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const res = await api.createBooking(
        {
          classroomId: input.classroomId,
          title: input.title,
          purpose: input.purpose,
          expectedAttendees: input.expectedAttendees,
          bookingDate: input.bookingDate,
          startTime: input.startTime,
          endTime: input.endTime,
        },
        idempotencyKey
      );

      const created = mapApiBooking(res.booking as Record<string, unknown>, user);
      setBookings((prev) => [created, ...prev]);

      const isConfirmed = created.status === 'CONFIRMED';
      pushNotification({
        title: isConfirmed ? 'Booking Confirmed' : 'Booking Request Submitted',
        message: `${room.roomCode} reserved for "${created.title}" on ${created.bookingDate} (${created.startTime}–${created.endTime}).`,
        type: 'BOOKING',
        isClassroomAllocated: isConfirmed,
        targetUserId: created.userId,
        departmentCode: input.userDepartmentCode,
        link:
          input.userRole === 'DEAN' || input.userRole === 'HOD'
            ? '/admin/bookings'
            : '/faculty/bookings',
      });

      return { ok: true, booking: created };
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as { alternatives?: BookingAlternatives } | undefined;
        return {
          ok: false,
          error: err.message,
          alternatives: details?.alternatives,
        };
      }
      return { ok: false, error: 'Unable to reach booking server. Please try again.' };
    }
  };

  const updateBookingStatus: DataContextValue['updateBookingStatus'] = async (
    bookingId,
    status,
    reason
  ) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required.' };
    }
    try {
      let res: { booking: unknown } | undefined;
      if (status === 'CONFIRMED') {
        res = await api.approveBooking(bookingId);
      } else if (status === 'REJECTED') {
        res = await api.rejectBooking(bookingId, reason || 'Rejected by Dean/HOD');
      } else if (status === 'CANCELLED') {
        res = await api.cancelBooking(bookingId, reason);
      }

      const serverBooking = res?.booking
        ? mapApiBooking(res.booking as Record<string, unknown>)
        : null;

      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? serverBooking ?? { ...b, status, rejectionReason: reason }
            : b
        )
      );

      const target = serverBooking || bookings.find((b) => b.id === bookingId);
      if (target) {
        const booker = users.find((u) => u.id === target.userId);
        pushNotification({
          title: `Booking ${status.replace('_', ' ')}`,
          message: `"${target.title}" on ${target.bookingDate} is now ${status.toLowerCase().replace('_', ' ')}.`,
          type: 'BOOKING',
          isClassroomAllocated: status === 'CONFIRMED',
          targetUserId: target.userId,
          departmentCode: booker?.departmentCode,
        });
      }
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update booking status.';
      return { ok: false, error: msg };
    }
  };

  const addClassroom = (room: Omit<Classroom, 'id'>) => {
    const newRoom: Classroom = { ...room, id: `c-${Date.now()}` };
    setClassrooms((prev) => [newRoom, ...prev]);
  };

  const updateClassroom = (id: string, updates: Partial<Classroom>) => {
    setClassrooms((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };

  const toggleClassroomMaintenance: DataContextValue['toggleClassroomMaintenance'] = async (id) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required.' };
    }
    const current = classrooms.find((c) => c.id === id);
    const nextStatus = current?.status === 'ACTIVE' ? 'UNDER_MAINTENANCE' : 'ACTIVE';
    const maintenanceUntil = nextStatus === 'UNDER_MAINTENANCE' ? getOffsetDateStr(4) : undefined;

    try {
      await api.updateClassroomStatus(id, {
        status: nextStatus,
        ...(nextStatus === 'UNDER_MAINTENANCE'
          ? { maintenanceUntil, confirmCancelBookings: true }
          : {}),
      });

      setClassrooms((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          return {
            ...c,
            status: nextStatus,
            maintenanceSource: nextStatus === 'UNDER_MAINTENANCE' ? 'MANUAL' : null,
            maintenanceUntil: maintenanceUntil ?? null,
          };
        })
      );
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update classroom status.';
      return { ok: false, error: msg };
    }
  };

  const addBuilding = (b: Omit<Building, 'id' | 'totalFloors'>) => {
    setBuildings((prev) => [...prev, { ...b, id: `b-${Date.now()}`, totalFloors: 0 }]);
  };

  const addFloor = (f: Omit<Floor, 'id'>) => {
    setFloors((prev) => [...prev, { ...f, id: `f-${Date.now()}` }]);
    setBuildings((prev) =>
      prev.map((b) => (b.id === f.buildingId ? { ...b, totalFloors: b.totalFloors + 1 } : b))
    );
  };

  const reviewSpamIssue: DataContextValue['reviewSpamIssue'] = async (
    issueId,
    verdict,
    reviewerName
  ) => {
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    if (getAuthToken()) {
      await api.reviewSpamIssue(issueId, verdict);
    }
    const now = new Date().toISOString();

    if (verdict === 'NOT_SPAM') {
      const wasRejected = target.status === 'REJECTED';
      setIssues((prev) =>
        prev.map((i) =>
          i.id === issueId
            ? {
                ...i,
                spamStatus: 'CLEAN',
                status: wasRejected ? 'PENDING' : i.status,
                resolutionNotes: wasRejected ? undefined : i.resolutionNotes,
                updatedAt: now,
                history: wasRejected
                  ? [
                      ...i.history,
                      {
                        id: `h-${Date.now()}`,
                        status: 'PENDING',
                        changedBy: reviewerName,
                        note: 'Appeal upheld — marked not spam',
                        timestamp: now,
                      },
                    ]
                  : i.history,
              }
            : i
        )
      );
      if (wasRejected) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === target.reportedById
              ? { ...u, spamStrikes: Math.max(0, (u.spamStrikes ?? 0) - 1) }
              : u
          )
        );
      }
      return;
    }

    setIssues((prev) =>
      prev.map((i) =>
        i.id === issueId
          ? {
              ...i,
              spamStatus: 'CONFIRMED_SPAM',
              status: 'REJECTED',
              resolutionNotes: 'Not a valid maintenance report',
              updatedAt: now,
              history: [
                ...i.history,
                {
                  id: `h-${Date.now()}`,
                  status: 'REJECTED',
                  changedBy: reviewerName,
                  note: 'Not a valid maintenance report',
                  timestamp: now,
                },
              ],
            }
          : i
      )
    );

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== target.reportedById) return u;
        const nextStrikes = (u.spamStrikes ?? 0) + 1;
        const blockedUntil =
          nextStrikes >= 3
            ? new Date(Date.now() + 7 * 86400_000).toISOString()
            : u.reportingBlockedUntil;
        return { ...u, spamStrikes: nextStrikes, reportingBlockedUntil: blockedUntil };
      })
    );
  };

  const appealSpamIssue: DataContextValue['appealSpamIssue'] = async (issueId, reason) => {
    if (getAuthToken()) {
      await api.appealSpamIssue(issueId, reason);
    }
    const now = new Date().toISOString();
    setIssues((prev) =>
      prev.map((i) =>
        i.id === issueId
          ? {
              ...i,
              spamStatus: 'FLAGGED',
              appealed: true,
              updatedAt: now,
              history: [
                ...i.history,
                {
                  id: `h-${Date.now()}`,
                  status: 'REJECTED',
                  changedBy: i.reportedByName,
                  note: reason?.trim() ? `Appeal submitted: ${reason.trim()}` : 'Appeal submitted',
                  timestamp: now,
                },
              ],
            }
          : i
      )
    );
  };

  const toggleUserReportingBlock: DataContextValue['toggleUserReportingBlock'] = async (
    userId,
    block
  ) => {
    const blockedUntil = block ? new Date(Date.now() + 7 * 86400_000).toISOString() : null;
    if (getAuthToken()) {
      await api.setUserReportingBlock(userId, blockedUntil, !block);
    }
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              reportingBlockedUntil: blockedUntil,
              ...(block ? {} : { spamStrikes: 0 }),
            }
          : u
      )
    );
  };

  const createIssue: DataContextValue['createIssue'] = async (input) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required. Please sign in.' };
    }

    try {
      const fd = new FormData();
      fd.append('locationType', input.locationType);
      if (input.buildingId) fd.append('buildingId', input.buildingId);
      if (input.floorId) fd.append('floorId', input.floorId);
      if (input.classroomId) fd.append('classroomId', input.classroomId);
      if (input.locationDescription) fd.append('locationDescription', input.locationDescription);
      fd.append('category', input.category);
      if (input.aiPredictedCategory) fd.append('aiPredictedCategory', input.aiPredictedCategory);
      if (typeof input.aiConfidence === 'number') {
        fd.append('aiConfidence', String(input.aiConfidence));
      }
      if (input.aiSummary) fd.append('aiSummary', input.aiSummary);
      fd.append('isSafetyHazard', String(input.isSafetyHazard));
      fd.append('makesRoomUnusable', String(input.makesRoomUnusable));
      fd.append('description', input.description);

      for (let i = 0; i < input.images.length; i++) {
        const res = await fetch(input.images[i]);
        const blob = await res.blob();
        fd.append('images', blob, `issue-photo-${i + 1}.jpg`);
      }

      const res = await api.createIssue(fd);
      const created = mapApiIssue(res.issue as Record<string, unknown>, user);
      setIssues((prev) => [created, ...prev]);

      if (created.assignedStaffId) {
        setStaff((prev) =>
          prev.map((s) =>
            s.id === created.assignedStaffId ? { ...s, activeTasks: s.activeTasks + 1 } : s
          )
        );
      }

      if (input.makesRoomUnusable && input.classroomId) {
        setClassrooms((prev) =>
          prev.map((c) =>
            c.id === input.classroomId
              ? { ...c, status: 'UNDER_MAINTENANCE', maintenanceSource: 'ISSUE' }
              : c
          )
        );
      }

      const deptCode = input.reporterDepartmentCode || user?.departmentCode || 'IT';
      pushNotification({
        title: `${deptCode} Dept Issue: ${created.complaintId}`,
        message: `${created.category.replace(/_/g, ' ')} • ${created.locationDescription}`,
        type: created.priority === 'CRITICAL' ? 'ALERT' : 'MAINTENANCE',
        departmentCode: deptCode,
        link: '/admin/maintenance',
      });

      return { ok: true, issue: created };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit maintenance issue.';
      return { ok: false, error: msg };
    }
  };

  const assignStaffToIssue: DataContextValue['assignStaffToIssue'] = async (
    issueId,
    staffId,
    assignedBy
  ) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required.' };
    }
    const member = staff.find((s) => s.id === staffId);
    const targetIssue = issues.find((i) => i.id === issueId);
    if (!member || !targetIssue || !doesIssueMatchStaffSpecialty(targetIssue, member)) {
      return { ok: false, error: 'Selected staff member does not match issue specialty.' };
    }

    try {
      await api.assignStaff(issueId, { staffId });
      const now = new Date().toISOString();

      setIssues((prev) =>
        prev.map((iss) => {
          if (iss.id !== issueId) return iss;
          return {
            ...iss,
            status: 'ASSIGNED',
            assignedStaffId: member.id,
            assignedStaffName: member.fullName,
            updatedAt: now,
            history: [
              ...iss.history,
              {
                id: `h-${Date.now()}`,
                status: 'ASSIGNED',
                changedBy: assignedBy,
                note: `Assigned to ${member.fullName} (${member.specialty}).`,
                timestamp: now,
              },
            ],
          };
        })
      );

      setStaff((prev) =>
        prev.map((s) => (s.id === staffId ? { ...s, activeTasks: s.activeTasks + 1 } : s))
      );

      pushNotification({
        title: 'Maintenance Task Assigned',
        message: `${member.fullName} assigned to issue ${targetIssue.complaintId}.`,
        type: 'MAINTENANCE',
        isReportedIssue: true,
        reportedById: targetIssue.reportedById,
        departmentCode: targetIssue.reporterDepartmentCode,
      });

      pushNotification({
        title: `New Repair Assigned (${targetIssue.complaintId})`,
        message: `${targetIssue.category.replace(/_/g, ' ')} • ${targetIssue.locationDescription}`,
        type: 'MAINTENANCE',
        isNewRepair: true,
        targetUserId: member.userId,
        link: '/staff/tasks',
      });

      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to assign staff.';
      return { ok: false, error: msg };
    }
  };

  const updateIssueStatus: DataContextValue['updateIssueStatus'] = async (
    issueId,
    status,
    changedBy,
    note,
    repairImages = []
  ) => {
    if (!getAuthToken()) {
      return { ok: false, error: 'Authentication required.' };
    }
    const target = issues.find((i) => i.id === issueId);

    try {
      if (status === 'PENDING' && (target?.status === 'RESOLVED' || target?.status === 'CLOSED')) {
        await api.reopenIssue(issueId, note);
      } else {
        const fd = new FormData();
        fd.append('status', status);
        if (note) fd.append('note', note);
        if (status === 'RESOLVED' && note) fd.append('resolutionNotes', note);
        for (let i = 0; i < repairImages.length; i++) {
          const res = await fetch(repairImages[i]);
          const blob = await res.blob();
          fd.append('images', blob, `repair-photo-${i + 1}.jpg`);
        }
        await api.updateIssueStatus(issueId, fd);
      }

      const now = new Date().toISOString();
      setIssues((prev) =>
        prev.map((iss) => {
          if (iss.id !== issueId) return iss;
          return {
            ...iss,
            status,
            resolutionNotes:
              status === 'RESOLVED' || status === 'CLOSED' ? note : iss.resolutionNotes,
            repairImages:
              repairImages.length > 0 ? [...iss.repairImages, ...repairImages] : iss.repairImages,
            updatedAt: now,
            history: [
              ...iss.history,
              {
                id: `h-${Date.now()}`,
                status,
                changedBy,
                note,
                timestamp: now,
              },
            ],
          };
        })
      );

      if ((status === 'RESOLVED' || status === 'CLOSED') && target?.classroomId) {
        setClassrooms((prev) =>
          prev.map((c) =>
            c.id === target.classroomId && c.maintenanceSource === 'ISSUE'
              ? { ...c, status: 'ACTIVE', maintenanceSource: null, maintenanceUntil: null }
              : c
          )
        );
        if (target.assignedStaffId) {
          setStaff((prev) =>
            prev.map((s) =>
              s.id === target.assignedStaffId
                ? {
                    ...s,
                    activeTasks: Math.max(0, s.activeTasks - 1),
                    completedThisMonth: s.completedThisMonth + 1,
                  }
                : s
            )
          );
        }
      }

      if (target) {
        pushNotification({
          title: `Issue ${target.complaintId}: ${status.replace('_', ' ')}`,
          message: `Your reported issue ${target.complaintId} is now ${status.toLowerCase().replace('_', ' ')}.`,
          type: 'MAINTENANCE',
          isReportedIssue: true,
          reportedById: target.reportedById,
          departmentCode: target.reporterDepartmentCode,
          link: '/student/issues',
        });
      }
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update issue status.';
      return { ok: false, error: msg };
    }
  };

  const toggleUserActive = (userId: string) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, isActive: !u.isActive } : u)));
  };

  const changeUserRole = (userId: string, role: User['role']) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
  };

  const markNotificationRead = async (id: string) => {
    if (!getAuthToken()) return;
    await api.markNotificationRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllNotificationsRead = async () => {
    if (!getAuthToken()) return;
    await api.markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <DataContext.Provider
      value={{
        buildings,
        floors,
        classrooms,
        bookings,
        issues,
        staff,
        users,
        notifications,
        loading,
        dataError,
        getLiveRoomStatus,
        checkBookingConflict,
        createBooking,
        updateBookingStatus,
        addClassroom,
        updateClassroom,
        toggleClassroomMaintenance,
        addBuilding,
        addFloor,
        createIssue,
        reviewSpamIssue,
        appealSpamIssue,
        toggleUserReportingBlock,
        assignStaffToIssue,
        updateIssueStatus,
        toggleUserActive,
        changeUserRole,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
};

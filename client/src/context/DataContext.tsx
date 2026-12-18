import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getAuthToken } from '../api/client';
import { useAuth } from './AuthContext';
import {
  Booking,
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
import {
  INITIAL_BOOKINGS,
  INITIAL_BUILDINGS,
  INITIAL_CLASSROOMS,
  INITIAL_FLOORS,
  INITIAL_ISSUES,
  INITIAL_NOTIFICATIONS,
  INITIAL_STAFF,
  INITIAL_USERS,
  MIT_DEPARTMENTS,
  TODAY,
} from '../data/mockData';

interface DataContextValue {
  buildings: Building[];
  floors: Floor[];
  classrooms: Classroom[];
  bookings: Booking[];
  issues: MaintenanceIssue[];
  staff: MaintenanceStaff[];
  users: User[];
  notifications: NotificationItem[];

  getLiveRoomStatus: (classroom: Classroom, date?: string, startTime?: string, endTime?: string) => LiveRoomStatus;
  checkBookingConflict: (classroomId: string, date: string, startTime: string, endTime: string, excludeBookingId?: string) => Booking | null;
  createBooking: (
    input: Omit<Booking, 'id' | 'status' | 'createdAt'> & { userDepartmentCode?: DepartmentCode }
  ) => { ok: boolean; error?: string; booking?: Booking };
  updateBookingStatus: (bookingId: string, status: Booking['status'], reason?: string) => void;

  addClassroom: (room: Omit<Classroom, 'id'>) => void;
  updateClassroom: (id: string, updates: Partial<Classroom>) => void;
  toggleClassroomMaintenance: (id: string) => void;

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
    isSafetyHazard: boolean;
    makesRoomUnusable: boolean;
    description: string;
    images: string[];
  }) => MaintenanceIssue;
  assignStaffToIssue: (issueId: string, staffId: string, assignedBy: string) => void;
  updateIssueStatus: (issueId: string, status: IssueStatus, changedBy: string, note: string, repairImages?: string[]) => void;

  toggleUserActive: (userId: string) => void;
  changeUserRole: (userId: string, role: User['role']) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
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
  staffProfile?: Pick<MaintenanceStaff, 'specialty'>
): boolean {
  if (!staffProfile) return false;
  const detectedCategory = issue.aiPredictedCategory || issue.category;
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

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [buildings, setBuildings] = useState<Building[]>(INITIAL_BUILDINGS);
  const [floors, setFloors] = useState<Floor[]>(INITIAL_FLOORS);
  const [classrooms, setClassrooms] = useState<Classroom[]>(INITIAL_CLASSROOMS);
  const [bookings, setBookings] = useState<Booking[]>(INITIAL_BOOKINGS);
  const [issues, setIssues] = useState<MaintenanceIssue[]>(INITIAL_ISSUES);
  const [staff, setStaff] = useState<MaintenanceStaff[]>(INITIAL_STAFF);
  const [users, setUsers] = useState<User[]>(INITIAL_USERS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

  useEffect(() => {
    if (!user || !getAuthToken()) return;

    // 1. Buildings & Floors
    api
      .getBuildings()
      .then((res) => {
        const rawBuildings = res.buildings as Array<Record<string, unknown>>;
        if (!Array.isArray(rawBuildings) || rawBuildings.length === 0) return;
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
        if (mappedFloors.length > 0) setFloors(mappedFloors);
      })
      .catch(() => {});

    // 2. Classrooms
    api
      .searchClassrooms({})
      .then((res) => {
        const rawRooms = res.classrooms as Array<Record<string, unknown>>;
        if (!Array.isArray(rawRooms) || rawRooms.length === 0) return;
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
      })
      .catch(() => {});

    // 3. Bookings
    api
      .getBookings()
      .then((res) => {
        const rawBookings = res.bookings as Array<Record<string, unknown>>;
        if (!Array.isArray(rawBookings)) return;
        const mapped: Booking[] = rawBookings.map((b) => ({
          id: String(b.id),
          classroomId: String(b.classroomId),
          userId: String(b.userId),
          userName: String(b.userName || 'User'),
          userRole: ((b.userRole === 'ADMIN' ? 'DEAN' : b.userRole) as UserRole) || 'FACULTY',
          title: String(b.title || ''),
          purpose: String(b.purpose || ''),
          expectedAttendees: Number(b.expectedAttendees ?? 30),
          bookingDate: String(b.bookingDate),
          startTime: String(b.startTime),
          endTime: String(b.endTime),
          status: (b.status as Booking['status']) || 'CONFIRMED',
          rejectionReason: b.rejectionReason ? String(b.rejectionReason) : undefined,
          createdAt: String(b.createdAt || new Date().toISOString()),
        }));
        setBookings(mapped);
      })
      .catch(() => {});

    // 4. Issues
    api
      .getIssues()
      .then((res) => {
        const rawIssues = res.issues as Array<Record<string, unknown>>;
        if (!Array.isArray(rawIssues)) return;
        const mapped: MaintenanceIssue[] = rawIssues.map((i) => ({
          id: String(i.id),
          complaintId: String(i.complaintId),
          reportedById: String(i.reportedBy || ''),
          reportedByName: String(i.reporterName || 'Reporter'),
          reporterRole: 'STUDENT',
          buildingId: String(i.buildingId || ''),
          classroomId: i.classroomId ? String(i.classroomId) : undefined,
          locationType: (i.locationType as IssueLocationType) || 'CLASSROOM',
          locationDescription: String(i.locationDescription || i.roomCode || i.buildingName || ''),
          category: (i.category as IssueCategory) || 'OTHER',
          priority: (i.priority as IssuePriority) || 'MEDIUM',
          isSafetyHazard: Boolean(i.isSafetyHazard),
          makesRoomUnusable: Boolean(i.makesRoomUnusable),
          status: (i.status as IssueStatus) || 'PENDING',
          assignedStaffName: i.assignedStaffName ? String(i.assignedStaffName) : undefined,
          description: String(i.description || ''),
          images: [],
          repairImages: [],
          history: [],
          createdAt: String(i.createdAt || new Date().toISOString()),
          updatedAt: String(i.createdAt || new Date().toISOString()),
        }));
        setIssues(mapped);
      })
      .catch(() => {});

    // 5. Staff & Users (for DEAN / HOD)
    if (user.role === 'DEAN' || user.role === 'HOD') {
      api
        .getStaff()
        .then((res) => {
          const rawStaff = res.staff as Array<Record<string, unknown>>;
          if (!Array.isArray(rawStaff) || rawStaff.length === 0) return;
          const mapped: MaintenanceStaff[] = rawStaff.map((s) => ({
            id: String(s.id),
            userId: String(s.userId),
            fullName: String(s.fullName),
            email: String(s.email),
            phone: String(s.phone || ''),
            specialty: Array.isArray(s.specializations) && s.specializations.length > 0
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
        .catch(() => {});

      api
        .getUsers()
        .then((res) => {
          const rawUsers = res.users as Array<Record<string, unknown>>;
          if (!Array.isArray(rawUsers) || rawUsers.length === 0) return;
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
              departmentCode: u.departmentCode ? (String(u.departmentCode) as DepartmentCode) : undefined,
              phone: u.phone ? String(u.phone) : undefined,
              isActive: u.isActive !== false,
              avatarInitials: fullName.split(/\s+/).map((p) => p[0]).join('').toUpperCase().slice(0, 2) || 'U',
              createdAt: String(u.createdAt || new Date().toISOString()),
            };
          });
          setUsers(mapped);
        })
        .catch(() => {});
    }

    // 6. Notifications
    api
      .getNotifications()
      .then((res) => {
        if (Array.isArray(res.items) && res.items.length > 0) {
          const mapped: NotificationItem[] = res.items.map((raw) => {
            const r = raw as Record<string, unknown>;
            const type = String(r.type || '');
            return {
              id: String(r.id),
              title: String(r.title || ''),
              message: String(r.message || ''),
              type: type.includes('BOOKING') ? 'BOOKING' : type.includes('ISSUE') || type.includes('ASSIGNMENT') ? 'MAINTENANCE' : 'SYSTEM',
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
      })
      .catch(() => {
        // Keep local notifications if backend is unavailable
      });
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
    date: string = TODAY,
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

  const createBooking: DataContextValue['createBooking'] = (input) => {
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

    if (room.status === 'UNDER_MAINTENANCE') {
      return { ok: false, error: `${room.roomCode} is currently Under Maintenance and cannot be booked.` };
    }
    if (input.startTime >= input.endTime) {
      return { ok: false, error: 'End time must be after start time.' };
    }
    if (input.expectedAttendees > room.seatingCapacity) {
      return { ok: false, error: `Expected attendees (${input.expectedAttendees}) exceed room capacity (${room.seatingCapacity}).` };
    }
    const conflict = checkBookingConflict(input.classroomId, input.bookingDate, input.startTime, input.endTime);
    if (conflict) {
      return {
        ok: false,
        error: `Conflict detected: ${room.roomCode} is already booked (${conflict.startTime}–${conflict.endTime}) for "${conflict.title}".`,
      };
    }

    const autoApprove =
      input.userRole === 'DEAN' || input.userRole === 'HOD' || input.userRole === 'FACULTY';
    const newBooking: Booking = {
      ...input,
      id: `bk-${Date.now()}`,
      status: autoApprove ? 'CONFIRMED' : 'PENDING_APPROVAL',
      createdAt: new Date().toISOString(),
    };
    setBookings((prev) => [newBooking, ...prev]);
    if (getAuthToken()) {
      api
        .createBooking({
          classroomId: input.classroomId,
          title: input.title,
          purpose: input.purpose,
          expectedAttendees: input.expectedAttendees,
          bookingDate: input.bookingDate,
          startTime: input.startTime,
          endTime: input.endTime,
        })
        .catch(() => {});
    }
    pushNotification({
      title: autoApprove ? 'Booking Confirmed' : 'Booking Request Submitted',
      message: `${room.roomCode} reserved for "${input.title}" on ${input.bookingDate} (${input.startTime}–${input.endTime}).`,
      type: 'BOOKING',
      isClassroomAllocated: autoApprove,
      targetUserId: input.userId,
      departmentCode: input.userDepartmentCode,
      link: input.userRole === 'DEAN' || input.userRole === 'HOD' ? '/admin/bookings' : '/faculty/bookings',
    });
    return { ok: true, booking: newBooking };
  };

  const updateBookingStatus = (bookingId: string, status: Booking['status'], reason?: string) => {
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? { ...b, status, rejectionReason: reason } : b))
    );
    if (getAuthToken()) {
      if (status === 'CONFIRMED') {
        api.approveBooking(bookingId).catch(() => {});
      } else if (status === 'REJECTED') {
        api.rejectBooking(bookingId, reason || 'Rejected by Dean/HOD').catch(() => {});
      } else if (status === 'CANCELLED') {
        api.cancelBooking(bookingId, reason).catch(() => {});
      }
    }
    const target = bookings.find((b) => b.id === bookingId);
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
  };

  const addClassroom = (room: Omit<Classroom, 'id'>) => {
    const newRoom: Classroom = { ...room, id: `c-${Date.now()}` };
    setClassrooms((prev) => [newRoom, ...prev]);
  };

  const updateClassroom = (id: string, updates: Partial<Classroom>) => {
    setClassrooms((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };

  const toggleClassroomMaintenance = (id: string) => {
    const current = classrooms.find((c) => c.id === id);
    const nextStatus = current?.status === 'ACTIVE' ? 'UNDER_MAINTENANCE' : 'ACTIVE';
    setClassrooms((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        return {
          ...c,
          status: nextStatus,
          maintenanceSource: nextStatus === 'UNDER_MAINTENANCE' ? 'MANUAL' : null,
          maintenanceUntil: nextStatus === 'UNDER_MAINTENANCE' ? '2026-12-22' : null,
        };
      })
    );
    if (getAuthToken()) {
      api
        .updateClassroomStatus(id, {
          status: nextStatus,
          ...(nextStatus === 'UNDER_MAINTENANCE'
            ? { maintenanceUntil: '2026-12-22', confirmCancelBookings: true }
            : {}),
        })
        .catch(() => {});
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

  const createIssue: DataContextValue['createIssue'] = (input) => {
    const priority: IssuePriority = input.isSafetyHazard
      ? 'CRITICAL'
      : input.makesRoomUnusable
      ? 'HIGH'
      : input.category === 'ELECTRICAL' || input.category === 'PLUMBING'
      ? 'HIGH'
      : 'MEDIUM';

    const count = issues.length + 41;
    const complaintId = `CMP-2026-00${count}`;
    const now = new Date().toISOString();

    const deptCode = input.reporterDepartmentCode || 'IT';
    const deptInfo = MIT_DEPARTMENTS.find((d) => d.code === deptCode);
    const routedToHodId = deptInfo ? `u-hod-${deptInfo.code.toLowerCase()}` : undefined;
    const routedToHodName = deptInfo?.hodName;

    const matchingStaff = staff
      .filter(
        (s) =>
          s.isAvailable &&
          s.activeTasks < s.maxCapacity &&
          doesIssueMatchStaffSpecialty(
            { category: input.category, aiPredictedCategory: input.category },
            s
          )
      )
      .sort((a, b) => a.activeTasks - b.activeTasks);
    const routedStaff = matchingStaff[0];

    const newIssue: MaintenanceIssue = {
      id: `iss-${Date.now()}`,
      complaintId,
      reportedById: input.reportedById,
      reportedByName: input.reportedByName,
      reporterRole: input.reporterRole,
      reporterDepartmentCode: deptCode,
      routedToHodId,
      routedToHodName,
      buildingId: input.buildingId,
      floorId: input.floorId,
      classroomId: input.classroomId,
      locationType: input.locationType,
      locationDescription: input.locationDescription,
      category: input.category,
      aiPredictedCategory: input.category,
      aiConfidence: 0.91,
      aiSummary: `AI detected ${input.category.toLowerCase().replace(/_/g, ' ')} issue from description & context.`,
      priority,
      isSafetyHazard: input.isSafetyHazard,
      makesRoomUnusable: input.makesRoomUnusable,
      status: routedStaff ? 'ASSIGNED' : 'PENDING',
      assignedStaffId: routedStaff?.id,
      assignedStaffName: routedStaff?.fullName,
      description: input.description,
      images: input.images,
      repairImages: [],
      history: [
        {
          id: `h-${Date.now()}`,
          status: routedStaff ? 'ASSIGNED' : 'PENDING',
          changedBy: `${input.reportedByName} (${deptCode})`,
          note: routedStaff
            ? `Auto-routed to ${routedStaff.fullName} (${routedStaff.specialty}).`
            : routedToHodName
            ? `Routed to ${deptCode} HOD (${routedToHodName}).`
            : 'Complaint registered and auto-prioritized.',
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    setIssues((prev) => [newIssue, ...prev]);

    if (routedStaff) {
      setStaff((prev) =>
        prev.map((s) => (s.id === routedStaff.id ? { ...s, activeTasks: s.activeTasks + 1 } : s))
      );
      pushNotification({
        title: `New Repair Assigned (${complaintId})`,
        message: `${input.category.replace(/_/g, ' ')} • ${input.locationDescription}`,
        type: 'MAINTENANCE',
        isNewRepair: true,
        targetUserId: routedStaff.userId,
        link: '/staff/tasks',
      });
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

    pushNotification({
      title: `${deptCode} Dept Issue: ${complaintId}`,
      message: `Routed to ${routedToHodName || 'HOD'} • ${input.locationDescription}`,
      type: priority === 'CRITICAL' ? 'ALERT' : 'MAINTENANCE',
      departmentCode: deptCode,
      link: '/admin/maintenance',
    });

    return newIssue;
  };

  const assignStaffToIssue = (issueId: string, staffId: string, assignedBy: string) => {
    const member = staff.find((s) => s.id === staffId);
    const targetIssue = issues.find((i) => i.id === issueId);
    if (!member || !targetIssue || !doesIssueMatchStaffSpecialty(targetIssue, member)) return;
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
    if (getAuthToken()) {
      api.assignStaff(issueId, { staffId }).catch(() => {});
    }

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
  };

  const updateIssueStatus = (
    issueId: string,
    status: IssueStatus,
    changedBy: string,
    note: string,
    repairImages: string[] = []
  ) => {
    const now = new Date().toISOString();
    const target = issues.find((i) => i.id === issueId);

    setIssues((prev) =>
      prev.map((iss) => {
        if (iss.id !== issueId) return iss;
        return {
          ...iss,
          status,
          resolutionNotes: status === 'RESOLVED' || status === 'CLOSED' ? note : iss.resolutionNotes,
          repairImages: repairImages.length > 0 ? [...iss.repairImages, ...repairImages] : iss.repairImages,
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
    if (getAuthToken()) {
      if (status === 'PENDING' && (target?.status === 'RESOLVED' || target?.status === 'CLOSED')) {
        api.reopenIssue(issueId, note).catch(() => {});
      } else {
        const fd = new FormData();
        fd.append('status', status);
        if (note) fd.append('note', note);
        if (status === 'RESOLVED' && note) fd.append('resolutionNotes', note);
        api.updateIssueStatus(issueId, fd).catch(() => {});
      }
    }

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
  };

  const toggleUserActive = (userId: string) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, isActive: !u.isActive } : u)));
  };

  const changeUserRole = (userId: string, role: User['role']) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    if (getAuthToken()) {
      api.markNotificationRead(id).catch(() => {});
    }
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (getAuthToken()) {
      api.markAllNotificationsRead().catch(() => {});
    }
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

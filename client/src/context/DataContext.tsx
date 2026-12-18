import React, { createContext, useContext, useState } from 'react';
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
import { evaluateClientIssueSpam } from '../utils/spamDetector';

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
  }) => { ok: boolean; error?: string; issue?: MaintenanceIssue };
  reviewSpamIssue: (issueId: string, verdict: 'NOT_SPAM' | 'SPAM', reviewerName: string) => void;
  appealSpamIssue: (issueId: string, reason?: string) => void;
  toggleUserReportingBlock: (userId: string, block: boolean) => void;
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
    if (user.role === 'FACULTY' && !n.isClassroomAllocated) {
      return false;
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
  const [buildings, setBuildings] = useState<Building[]>(INITIAL_BUILDINGS);
  const [floors, setFloors] = useState<Floor[]>(INITIAL_FLOORS);
  const [classrooms, setClassrooms] = useState<Classroom[]>(INITIAL_CLASSROOMS);
  const [bookings, setBookings] = useState<Booking[]>(INITIAL_BOOKINGS);
  const [issues, setIssues] = useState<MaintenanceIssue[]>(INITIAL_ISSUES);
  const [staff, setStaff] = useState<MaintenanceStaff[]>(INITIAL_STAFF);
  const [users, setUsers] = useState<User[]>(INITIAL_USERS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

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

    if (input.userRole === 'STUDENT') {
      const dayAgo = Date.now() - 86400_000;
      const pendingCount = bookings.filter(
        (b) => b.userId === input.userId && b.status === 'PENDING_APPROVAL'
      ).length;
      if (pendingCount >= 3) {
        return {
          ok: false,
          error: 'You already have 3 pending booking requests. Please wait for approval before submitting more.',
        };
      }
      const dailyCount = bookings.filter(
        (b) => b.userId === input.userId && new Date(b.createdAt).getTime() > dayAgo
      ).length;
      if (dailyCount >= 10) {
        return {
          ok: false,
          error: 'Daily booking request limit (10/24h) reached.',
        };
      }
    }

    const autoApprove =
      input.userRole === 'DEAN' || input.userRole === 'HOD' || input.userRole === 'FACULTY';
    const overlappingRooms = new Set(
      bookings
        .filter(
          (b) =>
            b.userId === input.userId &&
            b.status === 'PENDING_APPROVAL' &&
            b.bookingDate === input.bookingDate &&
            timesOverlap(b.startTime, b.endTime, input.startTime, input.endTime)
        )
        .map((b) => b.classroomId)
    );
    if (!autoApprove) overlappingRooms.add(input.classroomId);
    const hoardingFlag = !autoApprove && overlappingRooms.size >= 3;

    const newBooking: Booking = {
      ...input,
      id: `bk-${Date.now()}`,
      status: autoApprove ? 'CONFIRMED' : 'PENDING_APPROVAL',
      hoardingFlag,
      createdAt: new Date().toISOString(),
    };
    setBookings((prev) => [newBooking, ...prev]);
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
    setClassrooms((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const nextStatus = c.status === 'ACTIVE' ? 'UNDER_MAINTENANCE' : 'ACTIVE';
        return {
          ...c,
          status: nextStatus,
          maintenanceSource: nextStatus === 'UNDER_MAINTENANCE' ? 'MANUAL' : null,
          maintenanceUntil: nextStatus === 'UNDER_MAINTENANCE' ? '2026-12-22' : null,
        };
      })
    );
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
    const reporter: User = users.find((u) => u.id === input.reportedById) ?? {
      id: input.reportedById,
      fullName: input.reportedByName,
      email: '',
      role: input.reporterRole ?? 'STUDENT',
      isActive: true,
      avatarInitials: input.reportedByName.slice(0, 2).toUpperCase(),
      createdAt: new Date().toISOString(),
    };

    const spam = evaluateClientIssueSpam({
      user: reporter,
      description: input.description,
      locationDescription: input.locationDescription,
      isSafetyHazard: input.isSafetyHazard,
      images: input.images,
      existingIssues: issues,
    });

    if (spam.blockedError) {
      return { ok: false, error: spam.blockedError };
    }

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
    const routedStaff = spam.spamStatus === 'QUARANTINED' ? undefined : matchingStaff[0];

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
      spamScore: spam.spamScore,
      spamStatus: spam.spamStatus,
      spamReasons: spam.spamReasons,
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

    if (routedStaff && spam.spamStatus !== 'QUARANTINED') {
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

    if (input.makesRoomUnusable && input.classroomId && spam.spamStatus !== 'QUARANTINED') {
      setClassrooms((prev) =>
        prev.map((c) =>
          c.id === input.classroomId
            ? { ...c, status: 'UNDER_MAINTENANCE', maintenanceSource: 'ISSUE' }
            : c
        )
      );
    }

    if (spam.spamStatus !== 'QUARANTINED') {
      pushNotification({
        title: `${deptCode} Dept Issue: ${complaintId}`,
        message: `Routed to ${routedToHodName || 'HOD'} • ${input.locationDescription}`,
        type: priority === 'CRITICAL' ? 'ALERT' : 'MAINTENANCE',
        departmentCode: deptCode,
        link: '/admin/maintenance',
      });
    }

    return { ok: true, issue: newIssue };
  };

  const reviewSpamIssue: DataContextValue['reviewSpamIssue'] = (issueId, verdict, reviewerName) => {
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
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

  const appealSpamIssue: DataContextValue['appealSpamIssue'] = (issueId, reason) => {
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

  const toggleUserReportingBlock: DataContextValue['toggleUserReportingBlock'] = (userId, block) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              reportingBlockedUntil: block
                ? new Date(Date.now() + 7 * 86400_000).toISOString()
                : null,
              ...(block ? {} : { spamStrikes: 0 }),
            }
          : u
      )
    );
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
  };

  const markAllNotificationsRead = () => {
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

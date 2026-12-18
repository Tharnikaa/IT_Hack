export type UserRole = 'DEAN' | 'HOD' | 'FACULTY' | 'MAINTENANCE_STAFF' | 'STUDENT';

export type DepartmentCode =
  | 'AE'
  | 'AM'
  | 'EE'
  | 'IE'
  | 'PT'
  | 'RPT'
  | 'IT'
  | 'CT'
  | 'DASH';

export interface DepartmentInfo {
  code: DepartmentCode;
  name: string;
  hodName: string;
  hodUsername: string;
}

export type SpamStatus = 'CLEAN' | 'FLAGGED' | 'QUARANTINED' | 'CONFIRMED_SPAM';

export interface User {
  id: string;
  fullName: string;
  username?: string;
  regNumber?: string;
  email: string;
  role: UserRole;
  department?: string;
  departmentCode?: DepartmentCode;
  phone?: string;
  isActive: boolean;
  avatarInitials: string;
  spamStrikes?: number;
  reportingBlockedUntil?: string | null;
  createdAt: string;
}

export interface Building {
  id: string;
  name: string;
  code: string;
  blockName?: string;
  description: string;
  totalFloors: number;
}

export interface Floor {
  id: string;
  buildingId: string;
  floorNumber: number;
  floorName: string;
}

export type RoomType = 'LECTURE_HALL' | 'LAB' | 'SEMINAR_ROOM' | 'AUDITORIUM';
export type RoomOperationalStatus = 'ACTIVE' | 'UNDER_MAINTENANCE';
export type LiveRoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'UNDER_MAINTENANCE';

export interface FacilityItem {
  id: string;
  name: string;
  icon: string;
  quantity: number;
  isOperational: boolean;
}

export interface Classroom {
  id: string;
  roomCode: string;
  roomNumber: string;
  name: string;
  floorId: string;
  buildingId: string;
  departmentCode?: DepartmentCode;
  isSharedComplex?: boolean;
  seatingCapacity: number;
  roomType: RoomType;
  status: RoomOperationalStatus;
  maintenanceSource?: 'MANUAL' | 'ISSUE' | null;
  maintenanceUntil?: string | null;
  facilities: FacilityItem[];
  mapPosition: { row: number; col: number };
}

export type BookingStatus =
  | 'PENDING_APPROVAL'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export interface Booking {
  id: string;
  classroomId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  title: string;
  purpose: string;
  expectedAttendees: number;
  bookingDate: string; // YYYY-MM-DD
  startTime: string;   // HH:mm
  endTime: string;     // HH:mm
  status: BookingStatus;
  rejectionReason?: string;
  hoardingFlag?: boolean;
  createdAt: string;
}

export interface BookingAlternativeSlot {
  startTime: string;
  endTime: string;
}

export interface BookingAlternativeRoom {
  id: string;
  roomCode: string;
  roomNumber: string;
  buildingName?: string;
  floorName?: string;
  seatingCapacity: number;
  fitScore?: number;
}

export interface BookingAlternatives {
  sameRoom: BookingAlternativeSlot[];
  otherRooms: BookingAlternativeRoom[];
}

export type IssueLocationType =
  | 'CLASSROOM'
  | 'CORRIDOR'
  | 'WASHROOM'
  | 'STAIRS_LIFT'
  | 'OUTDOOR'
  | 'OTHER';

export type IssueCategory =
  | 'PROJECTOR_SMART_BOARD'
  | 'ELECTRICAL'
  | 'FURNITURE_SHORTAGE'
  | 'FURNITURE_DEFECT'
  | 'CLEANING'
  | 'AIR_CONDITIONING'
  | 'PLUMBING'
  | 'INTERNET_NETWORK'
  | 'OTHER';

export type IssuePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type IssueStatus =
  | 'PENDING'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REJECTED';

export interface IssueStatusHistoryItem {
  id: string;
  status: IssueStatus;
  changedBy: string;
  note: string;
  timestamp: string;
}

export interface MaintenanceIssue {
  id: string;
  complaintId: string;
  reportedById: string;
  reportedByName: string;
  reporterRole?: UserRole;
  reporterDepartmentCode?: DepartmentCode;
  routedToHodId?: string;
  routedToHodName?: string;
  buildingId: string;
  floorId?: string;
  classroomId?: string;
  locationType: IssueLocationType;
  locationDescription: string;
  category: IssueCategory;
  aiPredictedCategory?: IssueCategory;
  aiConfidence?: number;
  aiSummary?: string;
  priority: IssuePriority;
  isSafetyHazard: boolean;
  makesRoomUnusable: boolean;
  status: IssueStatus;
  description: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  resolutionNotes?: string;
  images: string[];
  repairImages: string[];
  history: IssueStatusHistoryItem[];
  spamScore?: number;
  spamStatus?: SpamStatus;
  spamReasons?: Record<string, number>;
  appealed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceStaff {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  specialty: string;
  specializations?: IssueCategory[];
  activeTasks: number;
  maxCapacity: number;
  completedThisMonth: number;
  avgResolutionHours: number;
  isAvailable: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'BOOKING' | 'MAINTENANCE' | 'SYSTEM' | 'ALERT';
  isClassroomAllocated?: boolean;
  isReportedIssue?: boolean;
  isNewRepair?: boolean;
  targetUserId?: string;
  reportedById?: string;
  departmentCode?: DepartmentCode;
  isRead: boolean;
  createdAt: string;
  link?: string;
}

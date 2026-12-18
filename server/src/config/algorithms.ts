import { IssueCategory, IssuePriority } from '@prisma/client';
import { env } from './env';

export const ALGO = {
  booking: {
    gridMinutes: 15,
    minMinutes: 30,
    maxHours: env.maxBookingHours,
    openTime: env.bookingOpenTime,
    closeTime: env.bookingCloseTime,
    maxAdvanceDays: env.maxAdvanceDays,
    retries: 1,
  },
  roomRank: {
    capacity: 0.5,
    facilities: 0.3,
    proximity: 0.2,
    floorPenalty: 0.2,
    planarPenalty: 0.5,
  },
  staffRank: {
    specialization: 0.6,
    spareCapacity: 0.4,
  },
  slaHours: {
    CRITICAL: 4,
    HIGH: 24,
    MEDIUM: 72,
    LOW: 24 * 7,
  } as Record<IssuePriority, number>,
  slaSqlInterval: {
    CRITICAL: '4 hours',
    HIGH: '24 hours',
    MEDIUM: '72 hours',
    LOW: '7 days',
  } as Record<IssuePriority, string>,
  duplicate: {
    windowHours: 48,
    similarity: 0.35,
    maxResults: 3,
  },
  workingDays: [1, 2, 3, 4, 5, 6], // ISO weekdays (Mon-Sat); Sunday off
};

export const CATEGORY_DEFAULT_PRIORITY: Record<IssueCategory, IssuePriority> = {
  ELECTRICAL: 'HIGH',
  PLUMBING: 'HIGH',
  PROJECTOR_SMART_BOARD: 'MEDIUM',
  AIR_CONDITIONING: 'MEDIUM',
  INTERNET_NETWORK: 'MEDIUM',
  OTHER: 'MEDIUM',
  FURNITURE_SHORTAGE: 'LOW',
  FURNITURE_DEFECT: 'LOW',
  CLEANING: 'LOW',
};

export const AI_CLASSIFIER_CATEGORIES: IssueCategory[] = [
  'PROJECTOR_SMART_BOARD',
  'ELECTRICAL',
  'AIR_CONDITIONING',
  'PLUMBING',
  'INTERNET_NETWORK',
  'FURNITURE_SHORTAGE',
  'FURNITURE_DEFECT',
  'CLEANING',
  'OTHER',
];

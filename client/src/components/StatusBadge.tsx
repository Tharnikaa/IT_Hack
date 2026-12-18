import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wrench,
  XCircle,
  Ban,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import {
  BookingStatus,
  IssuePriority,
  IssueStatus,
  LiveRoomStatus,
} from '../types';

export const RoomStatusBadge: React.FC<{ status: LiveRoomStatus; size?: 'sm' | 'md' }> = ({
  status,
  size = 'md',
}) => {
  const map: Record<
    LiveRoomStatus,
    { label: string; classes: string; icon: React.ReactNode }
  > = {
    AVAILABLE: {
      label: 'Available',
      classes: 'bg-available-tint text-on-available-tint border-available/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-available shrink-0" />,
    },
    OCCUPIED: {
      label: 'Occupied',
      classes: 'bg-occupied-tint text-on-occupied-tint border-occupied/30',
      icon: <XCircle className="w-3.5 h-3.5 text-occupied shrink-0" />,
    },
    RESERVED: {
      label: 'Reserved',
      classes: 'bg-reserved-tint text-on-reserved-tint border-reserved/30',
      icon: <Clock className="w-3.5 h-3.5 text-reserved shrink-0" />,
    },
    UNDER_MAINTENANCE: {
      label: 'Maintenance',
      classes: 'bg-maintenance-tint text-on-maintenance-tint border-maintenance/30',
      icon: <Wrench className="w-3.5 h-3.5 text-maintenance shrink-0" />,
    },
  };

  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-label font-medium ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-label-sm'
      } ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
};

export const BookingStatusBadge: React.FC<{ status: BookingStatus }> = ({ status }) => {
  const map: Record<BookingStatus, { label: string; classes: string; icon: React.ReactNode }> = {
    CONFIRMED: {
      label: 'Confirmed',
      classes: 'bg-available-tint text-on-available-tint border-available/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-available" />,
    },
    PENDING_APPROVAL: {
      label: 'Pending Approval',
      classes: 'bg-reserved-tint text-on-reserved-tint border-reserved/30',
      icon: <Clock className="w-3.5 h-3.5 text-reserved" />,
    },
    REJECTED: {
      label: 'Rejected',
      classes: 'bg-occupied-tint text-on-occupied-tint border-occupied/30',
      icon: <XCircle className="w-3.5 h-3.5 text-occupied" />,
    },
    CANCELLED: {
      label: 'Cancelled',
      classes: 'bg-maintenance-tint text-on-maintenance-tint border-maintenance/30',
      icon: <Ban className="w-3.5 h-3.5 text-maintenance" />,
    },
    COMPLETED: {
      label: 'Completed',
      classes: 'bg-light-teal text-on-light-teal border-accent-teal/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-accent-teal" />,
    },
  };
  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-label-sm font-medium ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
};

export const PriorityBadge: React.FC<{ priority: IssuePriority }> = ({ priority }) => {
  const map: Record<IssuePriority, { label: string; classes: string; icon: React.ReactNode }> = {
    CRITICAL: {
      label: 'Critical',
      classes: 'bg-occupied-tint text-on-occupied-tint border-occupied/40',
      icon: <ShieldAlert className="w-3.5 h-3.5 text-occupied" />,
    },
    HIGH: {
      label: 'High',
      classes: 'bg-reserved-tint text-on-reserved-tint border-reserved/40',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-reserved" />,
    },
    MEDIUM: {
      label: 'Medium',
      classes: 'bg-light-teal text-on-light-teal border-accent-teal/30',
      icon: <Clock className="w-3.5 h-3.5 text-accent-teal" />,
    },
    LOW: {
      label: 'Low',
      classes: 'bg-maintenance-tint text-on-maintenance-tint border-maintenance/30',
      icon: <Clock className="w-3.5 h-3.5 text-maintenance" />,
    },
  };
  const cfg = map[priority];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-label-sm font-medium ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
};

export const IssueStatusBadge: React.FC<{ status: IssueStatus }> = ({ status }) => {
  const map: Record<IssueStatus, { label: string; classes: string; icon: React.ReactNode }> = {
    PENDING: {
      label: 'Pending',
      classes: 'bg-reserved-tint text-on-reserved-tint border-reserved/30',
      icon: <Clock className="w-3.5 h-3.5 text-reserved" />,
    },
    ASSIGNED: {
      label: 'Assigned',
      classes: 'bg-light-teal text-on-light-teal border-accent-teal/30',
      icon: <Wrench className="w-3.5 h-3.5 text-accent-teal" />,
    },
    IN_PROGRESS: {
      label: 'In Progress',
      classes: 'bg-light-teal text-on-light-teal border-accent-teal/40',
      icon: <Loader2 className="w-3.5 h-3.5 text-accent-teal" />,
    },
    ON_HOLD: {
      label: 'On Hold',
      classes: 'bg-maintenance-tint text-on-maintenance-tint border-maintenance/30',
      icon: <Clock className="w-3.5 h-3.5 text-maintenance" />,
    },
    RESOLVED: {
      label: 'Resolved',
      classes: 'bg-available-tint text-on-available-tint border-available/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-available" />,
    },
    CLOSED: {
      label: 'Closed',
      classes: 'bg-available-tint text-on-available-tint border-available/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-available" />,
    },
    REJECTED: {
      label: 'Rejected',
      classes: 'bg-occupied-tint text-on-occupied-tint border-occupied/30',
      icon: <XCircle className="w-3.5 h-3.5 text-occupied" />,
    },
  };
  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-label-sm font-medium ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
};

import React, { useState } from 'react';
import { Check, X, Ban, Calendar } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { BookingStatus } from '../../types';
import { BookingStatusBadge } from '../../components/StatusBadge';

export const AdminBookingsPage: React.FC = () => {
  const { user } = useAuth();
  const { bookings, classrooms, updateBookingStatus } = useData();
  const [statusFilter, setStatusFilter] = useState<BookingStatus | 'ALL'>('ALL');
  const [actionError, setActionError] = useState<string | null>(null);
  const isHod = user?.role === 'HOD';

  const handleStatusUpdate = async (
    bookingId: string,
    status: BookingStatus,
    reason?: string
  ) => {
    setActionError(null);
    const res = await updateBookingStatus(bookingId, status, reason);
    if (!res.ok) {
      setActionError(res.error || 'Failed to update booking.');
    }
  };

  const filtered = bookings.filter(
    (b) => statusFilter === 'ALL' || b.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">All Classroom Bookings</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            {isHod
              ? 'Review reservation requests, approve pending bookings, and resolve schedule overrides.'
              : 'Campus-wide classroom reservation overview. Pending requests are routed to HODs for approval.'}
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as BookingStatus | 'ALL')}
          aria-label="Filter bookings by status"
          className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="REJECTED">Rejected</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
        >
          {actionError}
        </div>
      )}

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline dark:border-dark-outline text-label-sm text-secondary-text">
              <th className="py-3 px-4">Room &amp; Event</th>
              <th className="py-3 px-4">Requested By</th>
              <th className="py-3 px-4">Date &amp; Time</th>
              <th className="py-3 px-4">Attendees</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline dark:divide-dark-outline text-body-sm">
            {filtered.map((b) => {
              const room = classrooms.find((c) => c.id === b.classroomId);
              return (
                <tr key={b.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                  <td className="py-3 px-4">
                    <div className="font-mono text-mono-sm font-semibold text-accent-teal">
                      {room?.roomCode}
                    </div>
                    <div className="font-medium text-light-on-surface dark:text-dark-on-surface">
                      {b.title}
                    </div>
                    <div className="text-[12px] text-secondary-text truncate max-w-xs">{b.purpose}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{b.userName}</div>
                    <div className="text-[11px] text-secondary-text">{b.userRole}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-secondary-text" />
                      {b.bookingDate}
                    </div>
                    <div className="font-mono text-[12px] text-secondary-text">
                      {b.startTime} – {b.endTime}
                    </div>
                  </td>
                  <td className="py-3 px-4">{b.expectedAttendees}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <BookingStatusBadge status={b.status} />
                      {b.hoardingFlag && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-reserved-tint text-reserved">
                          Possible hoarding
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {b.status === 'PENDING_APPROVAL' &&
                        (isHod ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Approve booking ${b.title}`}
                              onClick={() => handleStatusUpdate(b.id, 'CONFIRMED')}
                              className="px-2.5 py-1 rounded-DEFAULT bg-available-tint text-available hover:bg-available hover:text-white text-[12px] font-medium inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              aria-label={`Reject booking ${b.title}`}
                              onClick={() => handleStatusUpdate(b.id, 'REJECTED', 'Rejected by HOD')}
                              className="px-2.5 py-1 rounded-DEFAULT bg-occupied-tint text-occupied hover:bg-occupied hover:text-white text-[12px] font-medium inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-[12px] text-secondary-text">Awaiting HOD Approval</span>
                        ))}
                      {b.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          aria-label={`Cancel booking ${b.title}`}
                          onClick={() => handleStatusUpdate(b.id, 'CANCELLED', 'Cancelled by Admin')}
                          className="px-2.5 py-1 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-secondary-text hover:text-occupied text-[12px] inline-flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

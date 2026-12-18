import React from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Users, Layers, CalendarPlus, Clock } from 'lucide-react';
import { Booking, Classroom } from '../../types';
import { ALHCStatus } from '../../data/alhcFloorData';
import { STATUS_STYLE } from '../alhc/ClassroomBlock';
import { useAuth } from '../../context/AuthContext';

interface DeptClassroomDetailsPanelProps {
  classroom: Classroom | null;
  departmentName?: string;
  status?: ALHCStatus;
  roomBookings: Booking[];
  onClose: () => void;
}

export const DeptClassroomDetailsPanel: React.FC<DeptClassroomDetailsPanelProps> = ({
  classroom,
  departmentName,
  status = 'available',
  roomBookings,
  onClose,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (!classroom) return null;

  const statusCfg = STATUS_STYLE[status];
  const canBook = user?.role === 'FACULTY' || user?.role === 'HOD' || user?.role === 'DEAN';

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-deep-navy/40">
      <div className="w-full md:max-w-md max-h-[88vh] md:max-h-full md:h-full bg-light-surface dark:bg-dark-surface border-t md:border-t-0 md:border-l border-light-outline dark:border-dark-outline rounded-t-lg md:rounded-none p-6 overflow-y-auto flex flex-col justify-between">
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-light-outline dark:border-dark-outline">
            <div>
              <span className="text-label-sm font-medium text-accent-teal">
                {departmentName || `${classroom.departmentCode} Department`}
              </span>
              <h2 className="text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {classroom.roomCode}
              </h2>
              <p className="text-body-sm text-secondary-text">{classroom.name}</p>
              <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-label-sm font-semibold border border-light-outline dark:border-dark-outline">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: statusCfg.dot }}
                />
                <span>{statusCfg.label}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close classroom details"
              className="p-2 rounded-DEFAULT hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-secondary-text"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Room Specs */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
              <div className="text-[11px] text-secondary-text flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Seating Capacity
              </div>
              <div className="text-title-md font-semibold mt-1">{classroom.seatingCapacity} Seats</div>
            </div>
            <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
              <div className="text-[11px] text-secondary-text flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Room Type
              </div>
              <div className="text-title-md font-semibold mt-1">
                {classroom.roomType === 'SEMINAR_ROOM' ? 'Seminar Room' : 'Lecture Hall'}
              </div>
            </div>
          </div>

          {/* Facilities */}
          <div>
            <div className="text-label-sm font-semibold text-secondary-text mb-2">Facilities</div>
            <div className="flex flex-wrap gap-2">
              {classroom.facilities.map((f) => (
                <span
                  key={f.id}
                  className="px-2.5 py-1 rounded-DEFAULT text-[12px] font-medium bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline"
                >
                  {f.name}
                </span>
              ))}
            </div>
          </div>

          {/* Bookings for this room */}
          <div>
            <div className="text-label-sm font-semibold text-secondary-text mb-2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Scheduled Classes
            </div>
            {roomBookings.length === 0 ? (
              <p className="text-body-sm text-secondary-text italic">
                No scheduled bookings for this room.
              </p>
            ) : (
              <div className="space-y-2">
                {roomBookings.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low"
                  >
                    <div className="font-medium text-body-sm">{b.title}</div>
                    <div className="text-[12px] text-secondary-text mt-0.5">
                      {b.userName} • {b.bookingDate} ({b.startTime} – {b.endTime})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer action */}
        {canBook && classroom.status !== 'UNDER_MAINTENANCE' && (
          <div className="pt-4 mt-6 border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/faculty/book', { state: { preselectedClassroomId: classroom.id } });
              }}
              className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white text-body-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <CalendarPlus className="w-4 h-4" />
              Book This Classroom
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

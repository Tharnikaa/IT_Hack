import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Users,
  Layers,
  Presentation,
  SquarePen,
  Clock,
  Calendar,
  CalendarPlus,
  SearchCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { ALHCClassroom, ALHC_FLOORS } from '../../data/alhcFloorData';
import { STATUS_STYLE } from './ClassroomBlock';
import { useAuth } from '../../context/AuthContext';

interface ClassroomDetailsPanelProps {
  classroom: ALHCClassroom | null;
  onClose: () => void;
}

export const ClassroomDetailsPanel: React.FC<ClassroomDetailsPanelProps> = ({
  classroom,
  onClose,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [showSchedule, setShowSchedule] = useState(true);
  const [showChecker, setShowChecker] = useState(false);
  const [checkStart, setCheckStart] = useState('11:30');
  const [checkEnd, setCheckEnd] = useState('12:30');
  const [checkResult, setCheckResult] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!classroom) return null;

  const floorMeta = ALHC_FLOORS.find((f) => f.floor === classroom.floor);
  const statusCfg = STATUS_STYLE[classroom.status];
  const canBook = user?.role === 'FACULTY' || user?.role === 'HOD' || user?.role === 'DEAN';

  const handleCheckSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (classroom.status === 'maintenance') {
      setCheckResult({
        ok: false,
        msg: `${classroom.roomNumber} is currently Under Maintenance.`,
      });
      return;
    }
    if (checkStart >= checkEnd) {
      setCheckResult({ ok: false, msg: 'End time must be after start time.' });
      return;
    }
    const conflict = classroom.demoSchedule.find(
      (s) => checkStart < s.endTime && checkEnd > s.startTime
    );
    if (conflict) {
      setCheckResult({
        ok: false,
        msg: `Slot conflicts with "${conflict.title}" (${conflict.timeRange}).`,
      });
    } else {
      setCheckResult({
        ok: true,
        msg: `${classroom.roomNumber} is available from ${checkStart} to ${checkEnd} (Demo check).`,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-deep-navy/40">
      {/* Desktop: Right Slide-Over | Mobile: Bottom Sheet */}
      <div className="w-full md:max-w-md max-h-[88vh] md:max-h-full md:h-full bg-light-surface dark:bg-dark-surface border-t md:border-t-0 md:border-l border-light-outline dark:border-dark-outline rounded-t-lg md:rounded-none p-6 overflow-y-auto flex flex-col justify-between">
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-light-outline dark:border-dark-outline">
            <div>
              <span className="text-label-sm font-medium text-accent-teal">
                Abdul Kalam Lecture Complex
              </span>
              <h2 className="text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {classroom.roomNumber}
              </h2>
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
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Classroom Information */}
          <div className="space-y-3">
            <h3 className="text-label-sm uppercase tracking-wider font-semibold text-secondary-text">
              Classroom Information
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
                <div className="text-[11px] text-secondary-text">Classroom ID</div>
                <div className="font-mono text-body-md font-semibold mt-0.5">
                  {classroom.roomNumber}
                </div>
              </div>
              <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
                <div className="text-[11px] text-secondary-text flex items-center gap-1">
                  <Layers className="w-3 h-3" /> Floor
                </div>
                <div className="text-body-md font-semibold mt-0.5">
                  {floorMeta?.label} ({classroom.floor})
                </div>
              </div>
              <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
                <div className="text-[11px] text-secondary-text flex items-center gap-1">
                  <Users className="w-3 h-3" /> Seating Capacity
                </div>
                <div className="text-body-md font-semibold mt-0.5">
                  {classroom.capacity} Students
                </div>
              </div>
              <div className="p-3 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline dark:border-dark-outline">
                <div className="text-[11px] text-secondary-text">Availability</div>
                <div className="text-body-md font-semibold mt-0.5">{statusCfg.label}</div>
              </div>
            </div>
          </div>

          {/* Available Facilities */}
          <div className="space-y-3">
            <h3 className="text-label-sm uppercase tracking-wider font-semibold text-secondary-text">
              Available Facilities
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {classroom.facilities.map((fac) => (
                <div
                  key={fac}
                  className="flex items-center gap-2.5 p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface-container-low text-body-sm font-medium"
                >
                  {fac === 'Smart Board' ? (
                    <Presentation className="w-4 h-4 text-accent-teal shrink-0" />
                  ) : (
                    <SquarePen className="w-4 h-4 text-primary-navy dark:text-dark-primary shrink-0" />
                  )}
                  <span>{fac}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Availability Information */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-label-sm uppercase tracking-wider font-semibold text-secondary-text">
                Availability Information
              </h3>
              <span className="text-[11px] text-secondary-text">Demo Schedule Data</span>
            </div>

            {classroom.nextAvailableSlot && (
              <div className="p-3 rounded-DEFAULT bg-light-teal/40 dark:bg-accent-teal/10 border border-accent-teal/30 flex items-center gap-2.5 text-body-sm">
                <Clock className="w-4 h-4 text-accent-teal shrink-0" />
                <div>
                  <span className="text-secondary-text">Next Available Slot: </span>
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    {classroom.nextAvailableSlot}
                  </strong>
                </div>
              </div>
            )}

            {showSchedule && (
              <div className="space-y-2">
                <div className="text-label-sm font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Today&apos;s Booking Schedule
                </div>
                {classroom.demoSchedule.length === 0 ? (
                  <p className="text-body-sm text-secondary-text p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline">
                    No scheduled sessions today.
                  </p>
                ) : (
                  classroom.demoSchedule.map((slot) => (
                    <div
                      key={slot.id}
                      className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low"
                    >
                      <div className="flex items-center justify-between text-body-sm font-semibold">
                        <span>{slot.title}</span>
                        <span className="font-mono text-[12px] text-accent-teal">
                          {slot.timeRange}
                        </span>
                      </div>
                      <div className="text-[12px] text-secondary-text mt-0.5">
                        {slot.instructor} • {slot.status === 'occupied' ? 'Occupied' : 'Reserved'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {showChecker && (
              <form
                onSubmit={handleCheckSlot}
                className="p-3.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline space-y-3 bg-light-surface-container-low dark:bg-dark-surface-container-low"
              >
                <div className="text-label-sm font-semibold">Check Time Slot Availability</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    value={checkStart}
                    onChange={(e) => setCheckStart(e.target.value)}
                    className="px-2.5 py-1.5 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
                  />
                  <input
                    type="time"
                    value={checkEnd}
                    onChange={(e) => setCheckEnd(e.target.value)}
                    className="px-2.5 py-1.5 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-DEFAULT bg-accent-teal text-on-accent-teal font-medium text-body-sm"
                >
                  Verify Slot
                </button>
                {checkResult && (
                  <div
                    className={`p-2 rounded-DEFAULT text-[12px] flex items-start gap-1.5 ${
                      checkResult.ok
                        ? 'bg-available-tint text-on-available-tint'
                        : 'bg-occupied-tint text-on-occupied-tint'
                    }`}
                  >
                    {checkResult.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{checkResult.msg}</span>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="pt-4 mt-6 border-t border-light-outline dark:border-dark-outline space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowSchedule((s) => !s)}
              className="py-2 px-3 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant hover:border-accent-teal text-body-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Calendar className="w-4 h-4 text-accent-teal" />
              {showSchedule ? 'Hide Schedule' : 'View Schedule'}
            </button>
            <button
              type="button"
              onClick={() => setShowChecker((c) => !c)}
              className="py-2 px-3 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant hover:border-accent-teal text-body-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <SearchCheck className="w-4 h-4 text-accent-teal" />
              Check Availability
            </button>
          </div>

          {canBook && (
            <button
              type="button"
              disabled={classroom.status === 'maintenance'}
              onClick={() => navigate(`/faculty/book?room=${classroom.roomNumber}`)}
              className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy disabled:opacity-40 text-white text-body-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <CalendarPlus className="w-4 h-4" />
              Book Classroom
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

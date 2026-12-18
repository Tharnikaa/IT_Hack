import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarPlus,
  DoorOpen,
  CalendarCheck,
  Users,
  AlertCircle,
  CheckCircle2,
  Ban,
  Clock,
  Sparkles,
} from 'lucide-react';
import { api, getAuthToken } from '../../api/client';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { KpiCard } from '../../components/KpiCard';
import { BookingStatusBadge, RoomStatusBadge } from '../../components/StatusBadge';
import { FACILITY_CATALOG } from '../../data/mockData';
import { BookingAlternatives } from '../../types';
import { getTodayDateStr } from '../../utils/date';

export const FacultyDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { classrooms, bookings, getLiveRoomStatus } = useData();
  const today = getTodayDateStr();

  const myBookings = bookings.filter((b) => b.userId === user?.id);
  const confirmedToday = myBookings.filter((b) => b.bookingDate === today && b.status === 'CONFIRMED');
  const availableNow = classrooms.filter((c) => getLiveRoomStatus(c, today) === 'AVAILABLE').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Faculty Workspace</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Welcome back, {user?.fullName}. Find smart rooms and manage your lecture reservations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/faculty/explore"
            className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-body-sm font-medium"
          >
            Explore Classrooms
          </Link>
          <Link
            to="/faculty/book"
            className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium inline-flex items-center gap-2"
          >
            <CalendarPlus className="w-4 h-4" />
            Book a Classroom
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="My Today's Sessions"
          value={confirmedToday.length}
          subtitle="Confirmed lectures & labs"
          icon={<CalendarCheck className="w-5 h-5" />}
          accent="teal"
        />
        <KpiCard
          title="Total My Bookings"
          value={myBookings.length}
          subtitle="Active & upcoming"
          icon={<CalendarPlus className="w-5 h-5" />}
          accent="navy"
        />
        <KpiCard
          title="Rooms Available Now"
          value={availableNow}
          subtitle="Ready for instant booking"
          icon={<DoorOpen className="w-5 h-5" />}
          accent="available"
        />
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-title-md font-semibold">My Upcoming Reservations</h2>
          <Link to="/faculty/bookings" className="text-label-sm text-accent-teal hover:underline">
            Manage All
          </Link>
        </div>
        {myBookings.length === 0 ? (
          <p className="text-body-sm text-secondary-text py-6 text-center">No reservations yet.</p>
        ) : (
          <div className="space-y-3">
            {myBookings.slice(0, 5).map((b) => {
              const room = classrooms.find((c) => c.id === b.classroomId);
              return (
                <div
                  key={b.id}
                  className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                        {room?.roomCode}
                      </span>
                      <span className="font-medium">{b.title}</span>
                    </div>
                    <div className="text-body-sm text-secondary-text">
                      {b.bookingDate} • {b.startTime}–{b.endTime} • {b.expectedAttendees} attendees
                    </div>
                  </div>
                  <BookingStatusBadge status={b.status} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ExploreClassroomsPage: React.FC = () => {
  const { classrooms, buildings, getLiveRoomStatus } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [minCapacity, setMinCapacity] = useState(0);
  const [selectedFac, setSelectedFac] = useState<string[]>([]);
  const [date, setDate] = useState(getTodayDateStr());
  const [startTime, setStartTime] = useState('10:30');
  const [endTime, setEndTime] = useState('11:30');

  const isRoomAllowedForUser = (c: (typeof classrooms)[number]) => {
    if (user?.role === 'DEAN') return true;
    if (c.isSharedComplex || c.buildingId === 'b-alhc') return true;
    return Boolean(user?.departmentCode && c.departmentCode === user.departmentCode);
  };

  const filtered = useMemo(() => {
    return classrooms.filter((c) => {
      if (!isRoomAllowedForUser(c)) return false;
      if (c.seatingCapacity < minCapacity) return false;
      if (selectedFac.length > 0) {
        const hasAll = selectedFac.every((fid) =>
          c.facilities.some((f) => f.id === fid && f.isOperational)
        );
        if (!hasAll) return false;
      }
      return true;
    });
  }, [classrooms, minCapacity, selectedFac, user?.role, user?.departmentCode]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Explore Classrooms</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Filter by seating capacity, operational facilities, and target time slot.
        </p>
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-label-sm font-medium text-secondary-text mb-1">
              Min Capacity
            </label>
            <input
              type="number"
              min={0}
              value={minCapacity}
              onChange={(e) => setMinCapacity(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-sm font-medium text-secondary-text mb-1">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-sm font-medium text-secondary-text mb-1">Start</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-sm font-medium text-secondary-text mb-1">End</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label-sm text-secondary-text">Required Facilities:</span>
          {FACILITY_CATALOG.map((fac) => {
            const active = selectedFac.includes(fac.id);
            return (
              <button
                key={fac.id}
                type="button"
                onClick={() =>
                  setSelectedFac((prev) =>
                    active ? prev.filter((id) => id !== fac.id) : [...prev, fac.id]
                  )
                }
                className={`px-2.5 py-1 rounded-full text-label-sm border ${
                  active
                    ? 'bg-light-teal text-on-light-teal border-accent-teal/40'
                    : 'border-light-outline dark:border-dark-outline text-secondary-text'
                }`}
              >
                {fac.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((c) => {
          const b = buildings.find((x) => x.id === c.buildingId);
          const status = getLiveRoomStatus(c, date, startTime, endTime);
          const allowed = isRoomAllowedForUser(c);
          return (
            <div
              key={c.id}
              className={`bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 flex flex-col justify-between gap-4 ${
                !allowed ? 'opacity-65' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm text-accent-teal font-semibold">
                        {c.roomCode}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-light-surface-container dark:bg-dark-surface-container text-secondary-text">
                        {c.isSharedComplex ? 'ALHC Shared' : `${c.departmentCode} Dept`}
                      </span>
                    </div>
                    <h3 className="text-title-md font-semibold mt-0.5">{c.name}</h3>
                    <div className="text-[12px] text-secondary-text">{b?.name}</div>
                  </div>
                  <RoomStatusBadge status={status} size="sm" />
                </div>
                <div className="flex items-center gap-3 text-body-sm text-secondary-text my-3">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {c.seatingCapacity} seats
                  </span>
                  <span>{c.roomType.replace('_', ' ')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {c.facilities.map((f) => (
                    <span
                      key={f.id}
                      className="px-2 py-0.5 rounded-sm bg-light-surface-container dark:bg-dark-surface-container text-[11px]"
                    >
                      {f.name}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!allowed || status === 'UNDER_MAINTENANCE' || status === 'OCCUPIED'}
                onClick={() =>
                  navigate(`/faculty/book?room=${c.id}&date=${date}&start=${startTime}&end=${endTime}`)
                }
                className="w-full py-2 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy disabled:opacity-40 text-white text-body-sm font-medium transition-colors"
              >
                {!allowed
                  ? `Restricted (${c.departmentCode} Dept Only)`
                  : status === 'AVAILABLE' || status === 'RESERVED'
                  ? 'Book This Room'
                  : 'Unavailable'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const BookClassroomPage: React.FC = () => {
  const [params] = useSearchParams();
  const { classrooms, checkBookingConflict, createBooking } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();

  const bookableClassrooms = useMemo(() => {
    if (user?.role === 'DEAN') return classrooms;
    return classrooms.filter(
      (c) =>
        c.isSharedComplex ||
        c.buildingId === 'b-alhc' ||
        (user?.departmentCode && c.departmentCode === user.departmentCode)
    );
  }, [classrooms, user]);

  const roomParam = params.get('room');
  const resolvedParamRoom =
    bookableClassrooms.find((c) => c.id === roomParam || c.roomCode === roomParam)?.id ||
    bookableClassrooms[0]?.id ||
    '';

  const [classroomId, setClassroomId] = useState(resolvedParamRoom);
  const [bookingDate, setBookingDate] = useState(params.get('date') || getTodayDateStr());
  const [startTime, setStartTime] = useState(params.get('start') || '12:00');
  const [endTime, setEndTime] = useState(params.get('end') || '13:00');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [expectedAttendees, setExpectedAttendees] = useState(30);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [alternatives, setAlternatives] = useState<BookingAlternatives | null>(null);
  const [serverConflictMsg, setServerConflictMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!classroomId && bookableClassrooms.length > 0) {
      setClassroomId(resolvedParamRoom || bookableClassrooms[0].id);
    }
  }, [bookableClassrooms.length, resolvedParamRoom]);

  const selectedRoom = classrooms.find((c) => c.id === classroomId);
  const liveConflict = checkBookingConflict(classroomId, bookingDate, startTime, endTime);

  useEffect(() => {
    if (!classroomId || !bookingDate || !startTime || !endTime || startTime >= endTime || !getAuthToken()) {
      setServerConflictMsg(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .checkAvailability({ classroomId, bookingDate, startTime, endTime })
        .then((res) => {
          if (cancelled) return;
          if (res.available === false) {
            const clash = res.conflictingBooking as
              | { title?: string; startTime?: string; endTime?: string }
              | null
              | undefined;
            if (res.reason === 'UNDER_MAINTENANCE') {
              setServerConflictMsg('This classroom is currently under maintenance.');
            } else if (clash) {
              setServerConflictMsg(
                `Conflict: booked ${clash.startTime}–${clash.endTime} for "${clash.title}".`
              );
            } else {
              setServerConflictMsg('Selected time slot is unavailable.');
            }
            const alts = res.alternatives as BookingAlternatives | undefined;
            setAlternatives(alts ?? null);
          } else {
            setServerConflictMsg(null);
            setAlternatives(null);
          }
        })
        .catch(() => {
          // Ignore transient availability check errors; submit still validates on server
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [classroomId, bookingDate, startTime, endTime]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await createBooking({
      classroomId,
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      userDepartmentCode: user.departmentCode,
      title,
      purpose,
      expectedAttendees,
      bookingDate,
      startTime,
      endTime,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error || 'Could not create booking.' });
      if (res.alternatives) {
        setAlternatives(res.alternatives);
      }
      return;
    }
    setAlternatives(null);
    setFeedback({ ok: true, msg: 'Booking confirmed! Redirecting to My Bookings...' });
    setTimeout(() => navigate('/faculty/bookings'), 900);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Book a Classroom</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Real-time overlap conflict detection prevents double bookings.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 space-y-4"
      >
        <div>
          <label className="block text-label-lg font-medium mb-1">
            Select Classroom ({user?.departmentCode ? `${user.departmentCode} Dept or ALHC` : 'All'})
          </label>
          <select
            value={classroomId}
            onChange={(e) => setClassroomId(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          >
            {bookableClassrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.roomCode} — {c.name} ({c.isSharedComplex ? 'ALHC Shared' : `${c.departmentCode} Dept`}, Cap: {c.seatingCapacity})
                {c.status === 'UNDER_MAINTENANCE' ? ' [UNDER MAINTENANCE]' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-label-lg font-medium mb-1">Date</label>
            <input
              type="date"
              required
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Start Time</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">End Time</label>
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
        </div>

        {(liveConflict || serverConflictMsg) && (
          <div
            role="alert"
            className="p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 flex items-start gap-2 text-body-sm"
          >
            <AlertCircle className="w-4 h-4 text-occupied shrink-0 mt-0.5" />
            <div>
              <strong>Schedule Conflict:</strong>{' '}
              {liveConflict
                ? `${selectedRoom?.roomCode} is already booked from ${liveConflict.startTime} to ${liveConflict.endTime} for "${liveConflict.title}".`
                : serverConflictMsg}
            </div>
          </div>
        )}

        {alternatives && (alternatives.sameRoom.length > 0 || alternatives.otherRooms.length > 0) && (
          <div
            aria-live="polite"
            className="p-3.5 rounded-DEFAULT bg-light-teal/40 dark:bg-accent-teal/10 border border-accent-teal/40 space-y-2.5 text-body-sm"
          >
            <div className="font-semibold flex items-center gap-1.5 text-primary-navy dark:text-dark-primary">
              <Sparkles className="w-4 h-4 text-accent-teal" />
              Suggested Alternatives
            </div>
            {alternatives.sameRoom.length > 0 && (
              <div>
                <div className="text-label-sm text-secondary-text mb-1">
                  Other free times in {selectedRoom?.roomCode}:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {alternatives.sameRoom.map((slot) => (
                    <button
                      key={`${slot.startTime}-${slot.endTime}`}
                      type="button"
                      onClick={() => {
                        setStartTime(slot.startTime);
                        setEndTime(slot.endTime);
                        setFeedback(null);
                      }}
                      className="px-2.5 py-1 rounded-DEFAULT border border-accent-teal/50 bg-light-surface dark:bg-dark-surface text-[12px] font-mono hover:bg-accent-teal hover:text-white transition-colors inline-flex items-center gap-1"
                    >
                      <Clock className="w-3 h-3" />
                      {slot.startTime}–{slot.endTime}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {alternatives.otherRooms.length > 0 && (
              <div>
                <div className="text-label-sm text-secondary-text mb-1">
                  Available rooms with matching facilities &amp; capacity:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {alternatives.otherRooms.map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => {
                        setClassroomId(alt.id);
                        setFeedback(null);
                      }}
                      className="px-2.5 py-1 rounded-DEFAULT border border-accent-teal/50 bg-light-surface dark:bg-dark-surface text-[12px] hover:bg-accent-teal hover:text-white transition-colors inline-flex items-center gap-1"
                    >
                      <DoorOpen className="w-3 h-3" />
                      <span className="font-mono font-semibold">{alt.roomCode}</span>
                      <span className="text-secondary-text">({alt.seatingCapacity} seats)</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-label-lg font-medium mb-1">Session Title</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., CS401 Distributed Systems Lecture"
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-label-lg font-medium mb-1">Expected Attendees</label>
            <input
              type="number"
              min={1}
              max={selectedRoom?.seatingCapacity || 200}
              value={expectedAttendees}
              onChange={(e) => setExpectedAttendees(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Room Capacity</label>
            <div className="px-3 py-2 rounded-DEFAULT bg-light-surface-container dark:bg-dark-surface-container text-body-sm">
              {selectedRoom?.seatingCapacity ?? 0} seats
            </div>
          </div>
        </div>

        <div>
          <label className="block text-label-lg font-medium mb-1">Purpose / Notes</label>
          <textarea
            rows={3}
            required
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Describe lecture, lab, or seminar requirements..."
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>

        {feedback && (
          <div
            role="alert"
            className={`p-3 rounded-DEFAULT border text-body-sm flex items-center gap-2 ${
              feedback.ok
                ? 'bg-available-tint text-on-available-tint border-available/30'
                : 'bg-occupied-tint text-on-occupied-tint border-occupied/30'
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {feedback.msg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || Boolean(liveConflict) || selectedRoom?.status === 'UNDER_MAINTENANCE'}
          className="w-full py-2.5 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy disabled:opacity-40 text-white font-medium text-body-md"
        >
          {submitting ? 'Confirming Reservation...' : 'Confirm Reservation'}
        </button>
      </form>
    </div>
  );
};

export const MyBookingsPage: React.FC = () => {
  const { user } = useAuth();
  const { bookings, classrooms, updateBookingStatus } = useData();
  const [actionError, setActionError] = useState<string | null>(null);
  const mine = bookings.filter((b) => b.userId === user?.id);

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
        >
          {actionError}
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-headline-lg font-semibold">My Bookings</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Track your confirmed, pending, and past classroom reservations.
          </p>
        </div>
        <Link
          to="/faculty/book"
          className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
        >
          New Booking
        </Link>
      </div>

      <div className="space-y-3">
        {mine.map((b) => {
          const room = classrooms.find((c) => c.id === b.classroomId);
          return (
            <div
              key={b.id}
              className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                    {room?.roomCode}
                  </span>
                  <span className="font-semibold">{b.title}</span>
                  <BookingStatusBadge status={b.status} />
                </div>
                <div className="text-body-sm text-secondary-text mt-1">
                  {b.bookingDate} • {b.startTime}–{b.endTime} • {b.purpose}
                </div>
              </div>
              {(b.status === 'CONFIRMED' || b.status === 'PENDING_APPROVAL') && (
                <button
                  type="button"
                  onClick={async () => {
                    setActionError(null);
                    const res = await updateBookingStatus(b.id, 'CANCELLED', 'Cancelled by user');
                    if (!res.ok) setActionError(res.error || 'Failed to cancel booking.');
                  }}
                  className="px-3 py-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm text-occupied hover:bg-occupied-tint inline-flex items-center gap-1.5 self-start sm:self-center"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

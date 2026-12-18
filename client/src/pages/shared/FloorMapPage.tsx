import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Calendar,
  Clock,
  Users,
  MonitorPlay,
  Wind,
  Wifi,
  Laptop,
  Presentation,
  SquarePen,
  X,
  Wrench,
  CalendarPlus,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { TODAY } from '../../data/mockData';
import { Classroom, LiveRoomStatus } from '../../types';
import { RoomStatusBadge } from '../../components/StatusBadge';

const FACILITY_ICON: Record<string, React.ReactNode> = {
  MonitorPlay: <MonitorPlay className="w-3.5 h-3.5" />,
  Wind: <Wind className="w-3.5 h-3.5" />,
  Wifi: <Wifi className="w-3.5 h-3.5" />,
  Laptop: <Laptop className="w-3.5 h-3.5" />,
  Presentation: <Presentation className="w-3.5 h-3.5" />,
  SquarePen: <SquarePen className="w-3.5 h-3.5" />,
};

const STATUS_CARD_BORDER: Record<LiveRoomStatus, string> = {
  AVAILABLE: 'border-available/40 hover:border-available',
  OCCUPIED: 'border-occupied/40 hover:border-occupied',
  RESERVED: 'border-reserved/40 hover:border-reserved',
  UNDER_MAINTENANCE: 'border-maintenance/40 hover:border-maintenance opacity-90',
};

export const FloorMapPage: React.FC = () => {
  const { buildings, floors, classrooms, bookings, issues, getLiveRoomStatus } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [selectedBuildingId, setSelectedBuildingId] = useState(buildings[0]?.id || '');
  const buildingFloors = useMemo(
    () => floors.filter((f) => f.buildingId === selectedBuildingId).sort((a, b) => a.floorNumber - b.floorNumber),
    [floors, selectedBuildingId]
  );

  const [selectedFloorId, setSelectedFloorId] = useState(buildingFloors[1]?.id || buildingFloors[0]?.id || '');
  const [previewDate, setPreviewDate] = useState(TODAY);
  const [previewStart, setPreviewStart] = useState('10:30');
  const [previewEnd, setPreviewEnd] = useState('11:30');
  const [statusFilter, setStatusFilter] = useState<LiveRoomStatus | 'ALL'>('ALL');
  const [drawerRoom, setDrawerRoom] = useState<Classroom | null>(null);

  const handleBuildingChange = (bId: string) => {
    setSelectedBuildingId(bId);
    const nextFloors = floors.filter((f) => f.buildingId === bId).sort((a, b) => a.floorNumber - b.floorNumber);
    setSelectedFloorId(nextFloors[0]?.id || '');
  };

  const floorRooms = useMemo(() => {
    return classrooms
      .filter((c) => c.floorId === selectedFloorId)
      .filter((c) => {
        if (statusFilter === 'ALL') return true;
        return getLiveRoomStatus(c, previewDate, previewStart, previewEnd) === statusFilter;
      });
  }, [classrooms, selectedFloorId, statusFilter, previewDate, previewStart, previewEnd, getLiveRoomStatus]);

  const counts = useMemo(() => {
    const allOnFloor = classrooms.filter((c) => c.floorId === selectedFloorId);
    const c = { AVAILABLE: 0, OCCUPIED: 0, RESERVED: 0, UNDER_MAINTENANCE: 0 };
    allOnFloor.forEach((r) => {
      c[getLiveRoomStatus(r, previewDate, previewStart, previewEnd)]++;
    });
    return c;
  }, [classrooms, selectedFloorId, previewDate, previewStart, previewEnd, getLiveRoomStatus]);

  const drawerBookings = drawerRoom
    ? bookings.filter((b) => b.classroomId === drawerRoom.id && b.bookingDate === previewDate && b.status !== 'CANCELLED')
    : [];
  const drawerIssues = drawerRoom
    ? issues.filter((i) => i.classroomId === drawerRoom.id && i.status !== 'CLOSED')
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Interactive Floor Map</h1>
          <p className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant mt-0.5">
            Live spatial availability across campus buildings, floors, and time slots.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label-sm px-2.5 py-1 rounded-full bg-available-tint text-on-available-tint border border-available/30">
            Available: {counts.AVAILABLE}
          </span>
          <span className="text-label-sm px-2.5 py-1 rounded-full bg-occupied-tint text-on-occupied-tint border border-occupied/30">
            Occupied: {counts.OCCUPIED}
          </span>
          <span className="text-label-sm px-2.5 py-1 rounded-full bg-reserved-tint text-on-reserved-tint border border-reserved/30">
            Reserved: {counts.RESERVED}
          </span>
          <span className="text-label-sm px-2.5 py-1 rounded-full bg-maintenance-tint text-on-maintenance-tint border border-maintenance/30">
            Maintenance: {counts.UNDER_MAINTENANCE}
          </span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-end">
        <div>
          <label className="block text-label-sm font-medium text-secondary-text mb-1">Building</label>
          <div className="relative">
            <Building2 className="w-4 h-4 text-accent-teal absolute left-3 top-1/2 -translate-y-1/2" />
            <select
              value={selectedBuildingId}
              onChange={(e) => handleBuildingChange(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-label-sm font-medium text-secondary-text mb-1">Floor</label>
          <select
            value={selectedFloorId}
            onChange={(e) => setSelectedFloorId(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          >
            {buildingFloors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.floorName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-label-sm font-medium text-secondary-text mb-1">Date</label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="date"
              value={previewDate}
              onChange={(e) => setPreviewDate(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-label-sm font-medium text-secondary-text mb-1">Time Window</label>
          <div className="flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-secondary-text shrink-0" />
            <input
              type="time"
              value={previewStart}
              onChange={(e) => setPreviewStart(e.target.value)}
              className="w-full px-2 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
            <span className="text-secondary-text">–</span>
            <input
              type="time"
              value={previewEnd}
              onChange={(e) => setPreviewEnd(e.target.value)}
              className="w-full px-2 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-label-sm font-medium text-secondary-text mb-1">Status Filter</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as LiveRoomStatus | 'ALL')}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available Only</option>
            <option value="OCCUPIED">Occupied</option>
            <option value="RESERVED">Reserved</option>
            <option value="UNDER_MAINTENANCE">Under Maintenance</option>
          </select>
        </div>
      </div>

      {/* Floor Plan Architectural Canvas */}
      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-light-outline dark:border-dark-outline">
          <div className="text-title-md font-semibold">
            {buildings.find((b) => b.id === selectedBuildingId)?.name} —{' '}
            {buildingFloors.find((f) => f.id === selectedFloorId)?.floorName}
          </div>
          <span className="text-label-sm text-secondary-text">Click any room to inspect schedule &amp; actions</span>
        </div>

        {floorRooms.length === 0 ? (
          <div className="py-12 text-center text-secondary-text text-body-md">
            No classrooms match the selected floor and status filter.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Corridor Banner */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {floorRooms.map((room) => {
                const liveStatus = getLiveRoomStatus(room, previewDate, previewStart, previewEnd);
                const activeBooking = bookings.find(
                  (b) =>
                    b.classroomId === room.id &&
                    b.bookingDate === previewDate &&
                    b.status === 'CONFIRMED' &&
                    previewStart < b.endTime &&
                    previewEnd > b.startTime
                );

                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setDrawerRoom(room)}
                    className={`text-left p-4 rounded-lg border-2 bg-light-surface-container-low dark:bg-dark-surface-container-low transition-all ${STATUS_CARD_BORDER[liveStatus]}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <span className="font-mono text-mono-sm font-semibold text-primary-navy dark:text-dark-primary">
                          {room.roomCode}
                        </span>
                        <h3 className="text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {room.name}
                        </h3>
                      </div>
                      <RoomStatusBadge status={liveStatus} size="sm" />
                    </div>

                    <div className="flex items-center gap-4 text-body-sm text-secondary-text dark:text-dark-on-surface-variant mb-3">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {room.seatingCapacity} seats
                      </span>
                      <span className="text-[11px] uppercase tracking-wide font-medium">
                        {room.roomType.replace('_', ' ')}
                      </span>
                    </div>

                    {activeBooking && (
                      <div className="mb-3 px-2.5 py-1.5 rounded-sm bg-occupied-tint/60 dark:bg-occupied/10 text-[12px] text-on-occupied-tint dark:text-occupied truncate">
                        {activeBooking.startTime}–{activeBooking.endTime}: {activeBooking.title}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {room.facilities.map((fac) => (
                        <span
                          key={fac.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] border ${
                            fac.isOperational
                              ? 'border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              : 'border-occupied/30 bg-occupied-tint text-occupied line-through'
                          }`}
                        >
                          {FACILITY_ICON[fac.icon]}
                          {fac.name}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Room Detail Slide-Over Drawer */}
      {drawerRoom && (
        <div className="fixed inset-0 z-50 flex justify-end bg-deep-navy/40">
          <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface h-full border-l border-light-outline dark:border-dark-outline p-6 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-light-outline dark:border-dark-outline">
                <div>
                  <span className="font-mono text-mono-sm text-accent-teal">{drawerRoom.roomCode}</span>
                  <h2 className="text-headline-md font-semibold mt-0.5">{drawerRoom.name}</h2>
                  <p className="text-body-sm text-secondary-text">
                    Capacity: {drawerRoom.seatingCapacity} • {drawerRoom.roomType.replace('_', ' ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerRoom(null)}
                  className="p-1.5 rounded-DEFAULT hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <div className="text-label-sm font-medium text-secondary-text mb-2">Live Status</div>
                <RoomStatusBadge
                  status={getLiveRoomStatus(drawerRoom, previewDate, previewStart, previewEnd)}
                />
              </div>

              <div>
                <div className="text-label-sm font-medium text-secondary-text mb-2">Facilities</div>
                <div className="grid grid-cols-2 gap-2">
                  {drawerRoom.facilities.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between px-3 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm"
                    >
                      <span className="flex items-center gap-2">
                        {FACILITY_ICON[f.icon]}
                        {f.name} (×{f.quantity})
                      </span>
                      <span className={f.isOperational ? 'text-available text-[11px]' : 'text-occupied text-[11px]'}>
                        {f.isOperational ? 'OK' : 'Fault'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-label-sm font-medium text-secondary-text mb-2">
                  Schedule on {previewDate}
                </div>
                {drawerBookings.length === 0 ? (
                  <p className="text-body-sm text-secondary-text">No bookings scheduled for this date.</p>
                ) : (
                  <div className="space-y-2">
                    {drawerBookings.map((b) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container"
                      >
                        <div className="font-medium text-body-sm">{b.title}</div>
                        <div className="text-[12px] text-secondary-text">
                          {b.startTime}–{b.endTime} • {b.userName} ({b.status})
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {drawerIssues.length > 0 && (
                <div>
                  <div className="text-label-sm font-medium text-occupied mb-2">Active Maintenance Issues</div>
                  {drawerIssues.map((iss) => (
                    <div
                      key={iss.id}
                      className="p-3 rounded-DEFAULT border border-occupied/30 bg-occupied-tint/40 text-body-sm"
                    >
                      <div className="font-mono text-[11px] font-semibold">{iss.complaintId}</div>
                      <div>{iss.description}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 mt-6 border-t border-light-outline dark:border-dark-outline flex gap-3">
              {(user?.role === 'ADMIN' || user?.role === 'FACULTY') && (
                <button
                  type="button"
                  onClick={() => navigate(`/faculty/book?room=${drawerRoom.id}`)}
                  className="flex-1 py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white text-body-sm font-medium flex items-center justify-center gap-2"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Book Room
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(`/student/report?room=${drawerRoom.id}`)}
                className="flex-1 py-2.5 px-4 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant hover:border-accent-teal text-body-sm font-medium flex items-center justify-center gap-2"
              >
                <Wrench className="w-4 h-4" />
                Report Issue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

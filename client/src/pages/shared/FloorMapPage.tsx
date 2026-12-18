import React, { useMemo, useState } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Building2,
  FilterX,
} from 'lucide-react';
import {
  ALHC_CLASSROOMS,
  ALHC_FLOORS,
  ALHCClassroom,
  ALHCFloorNumber,
  ALHCStatus,
} from '../../data/alhcFloorData';
import { FloorPlan } from '../../components/alhc/FloorPlan';
import { ClassroomDetailsPanel } from '../../components/alhc/ClassroomDetailsPanel';
import { STATUS_STYLE } from '../../components/alhc/ClassroomBlock';
import { DeptFloorPlan } from '../../components/dept/DeptFloorPlan';
import { DeptClassroomDetailsPanel } from '../../components/dept/DeptClassroomDetailsPanel';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { MIT_DEPARTMENTS } from '../../data/mockData';
import { getTodayDateStr } from '../../utils/date';
import { Classroom, DepartmentCode, LiveRoomStatus } from '../../types';

const toAlhcStatus = (s: LiveRoomStatus): ALHCStatus => {
  switch (s) {
    case 'OCCUPIED':
      return 'occupied';
    case 'RESERVED':
      return 'reserved';
    case 'UNDER_MAINTENANCE':
      return 'maintenance';
    default:
      return 'available';
  }
};

export const FloorMapPage: React.FC = () => {
  const { user } = useAuth();
  const { classrooms, bookings, getLiveRoomStatus } = useData();

  const canViewDeptLayout =
    user?.role === 'DEAN' || user?.role === 'HOD' || user?.role === 'FACULTY' || user?.role === 'STUDENT';
  const isDean = user?.role === 'DEAN';

  const [layoutMode, setLayoutMode] = useState<'ALHC' | 'DEPT'>('ALHC');
  const [deanSelectedDept, setDeanSelectedDept] = useState<DepartmentCode>(
    MIT_DEPARTMENTS[0].code
  );
  const [selectedDeptClassroom, setSelectedDeptClassroom] = useState<Classroom | null>(null);

  const [selectedFloor, setSelectedFloor] = useState<ALHCFloorNumber>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ALHCStatus | 'ALL'>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedClassroom, setSelectedClassroom] = useState<ALHCClassroom | null>(null);

  const effectiveLayout = canViewDeptLayout ? layoutMode : 'ALHC';
  const activeDeptCode: DepartmentCode = isDean
    ? deanSelectedDept
    : user?.departmentCode || 'IT';
  const activeDeptMeta = MIT_DEPARTMENTS.find((d) => d.code === activeDeptCode);

  const deptClassrooms = useMemo(
    () =>
      classrooms.filter(
        (c) => c.buildingId === 'b-depts' && c.departmentCode === activeDeptCode
      ),
    [classrooms, activeDeptCode]
  );

  const today = getTodayDateStr();
  const getDeptStatus = (c: Classroom): ALHCStatus =>
    toAlhcStatus(getLiveRoomStatus(c, today));

  const getActiveBooking = (c: Classroom) => {
    if (c.status === 'UNDER_MAINTENANCE') return undefined;
    return bookings.find(
      (b) =>
        b.classroomId === c.id &&
        b.bookingDate === today &&
        b.status === 'CONFIRMED' &&
        b.startTime < '11:30' &&
        b.endTime > '10:30'
    );
  };

  const floorClassrooms = useMemo(
    () => ALHC_CLASSROOMS.filter((c) => c.floor === selectedFloor),
    [selectedFloor]
  );

  // Dynamically derived floor statistics from the active layout's classrooms
  const floorStats = useMemo(() => {
    if (effectiveLayout === 'DEPT') {
      const statuses = deptClassrooms.map((c) => toAlhcStatus(getLiveRoomStatus(c, today)));
      return {
        total: deptClassrooms.length,
        available: statuses.filter((s) => s === 'available').length,
        occupied: statuses.filter((s) => s === 'occupied').length,
        reserved: statuses.filter((s) => s === 'reserved').length,
        maintenance: statuses.filter((s) => s === 'maintenance').length,
      };
    }
    return {
      total: floorClassrooms.length,
      available: floorClassrooms.filter((c) => c.status === 'available').length,
      occupied: floorClassrooms.filter((c) => c.status === 'occupied').length,
      reserved: floorClassrooms.filter((c) => c.status === 'reserved').length,
      maintenance: floorClassrooms.filter((c) => c.status === 'maintenance').length,
    };
  }, [effectiveLayout, deptClassrooms, floorClassrooms, getLiveRoomStatus]);

  // Matching classrooms on current view for filtering
  const matchingIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const ids = new Set<string>();
    const effectiveStatus = onlyAvailable ? 'available' : statusFilter;

    if (effectiveLayout === 'DEPT') {
      deptClassrooms.forEach((c) => {
        const st = toAlhcStatus(getLiveRoomStatus(c, today));
        const matchSearch =
          !q ||
          c.roomCode.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q);
        const matchStatus = effectiveStatus === 'ALL' || st === effectiveStatus;
        if (matchSearch && matchStatus) {
          ids.add(c.id);
        }
      });
      return ids;
    }

    floorClassrooms.forEach((c) => {
      const matchSearch = !q || c.roomNumber.toLowerCase().includes(q);
      const matchStatus = effectiveStatus === 'ALL' || c.status === effectiveStatus;
      if (matchSearch && matchStatus) {
        ids.add(c.id);
      }
    });
    return ids;
  }, [
    effectiveLayout,
    deptClassrooms,
    floorClassrooms,
    searchQuery,
    statusFilter,
    onlyAvailable,
    getLiveRoomStatus,
  ]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) return;
    if (effectiveLayout === 'DEPT') {
      const exact = deptClassrooms.find((c) => c.roomCode.toLowerCase() === trimmed);
      const partial = deptClassrooms.filter((c) =>
        c.roomCode.toLowerCase().includes(trimmed)
      );
      const target = exact || (partial.length === 1 ? partial[0] : null);
      if (target) setSelectedDeptClassroom(target);
      return;
    }
    // Search across all 28 ALHC classrooms; if exact/unique match, jump to floor & open details
    const exact = ALHC_CLASSROOMS.find(
      (c) => c.roomNumber.toLowerCase() === trimmed
    );
    const partialMatches = ALHC_CLASSROOMS.filter((c) =>
      c.roomNumber.toLowerCase().includes(trimmed)
    );
    const target = exact || (partialMatches.length === 1 ? partialMatches[0] : null);
    if (target) {
      setSelectedFloor(target.floor);
      setSelectedClassroom(target);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setOnlyAvailable(false);
    setSelectedClassroom(null);
    setSelectedDeptClassroom(null);
  };

  const currentFloorMeta = ALHC_FLOORS.find((f) => f.floor === selectedFloor);

  return (
    <div
      className={`space-y-4 ${
        isFullscreen
          ? 'fixed inset-0 z-40 bg-light-background dark:bg-dark-background p-6 overflow-y-auto'
          : ''
      }`}
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-label-sm font-medium text-accent-teal">
            <Building2 className="w-4 h-4" />
            <span>Madras Institute of Technology, Anna University</span>
          </div>
          <h1 className="text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface mt-0.5">
            {effectiveLayout === 'ALHC'
              ? 'Abdul Kalam Lecture Complex (ALHC) — Floor Map'
              : `${activeDeptMeta?.name || activeDeptCode} (${activeDeptCode}) — Dept Classroom Layout`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Layout Switcher for Dean, HOD & Faculty */}
          {canViewDeptLayout && (
            <div className="inline-flex rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-1">
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('ALHC');
                  setSelectedDeptClassroom(null);
                  setSearchQuery('');
                }}
                className={`px-3 py-1.5 rounded-DEFAULT text-label-sm font-semibold transition-colors ${
                  effectiveLayout === 'ALHC'
                    ? 'bg-primary-navy text-white dark:bg-accent-teal dark:text-on-accent-teal'
                    : 'text-secondary-text hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                ALHC Layout
              </button>
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('DEPT');
                  setSelectedClassroom(null);
                  setSearchQuery('');
                }}
                className={`px-3 py-1.5 rounded-DEFAULT text-label-sm font-semibold transition-colors ${
                  effectiveLayout === 'DEPT'
                    ? 'bg-primary-navy text-white dark:bg-accent-teal dark:text-on-accent-teal'
                    : 'text-secondary-text hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                Dept Classrooms
              </button>
            </div>
          )}

          {/* Status Legend */}
          <div className="flex flex-wrap items-center gap-3 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg px-3.5 py-2">
            {(['available', 'occupied', 'reserved', 'maintenance'] as ALHCStatus[]).map((st) => (
              <div key={st} className="inline-flex items-center gap-1.5 text-label-sm font-medium">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: STATUS_STYLE[st].dot }}
                />
                <span>{STATUS_STYLE[st].label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Floor Selector (ALHC) or Department Selector (Dept Classrooms) */}
      {effectiveLayout === 'ALHC' ? (
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {ALHC_FLOORS.map((f) => {
              const active = f.floor === selectedFloor;
              return (
                <button
                  key={f.floor}
                  type="button"
                  onClick={() => {
                    setSelectedFloor(f.floor);
                    setSelectedClassroom(null);
                  }}
                  className={`px-3.5 py-2 rounded-DEFAULT text-body-sm font-medium border transition-colors duration-state-change ${
                    active
                      ? 'bg-primary-navy text-white border-primary-navy dark:bg-accent-teal dark:text-on-accent-teal dark:border-accent-teal'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-accent-teal'
                  }`}
                >
                  {f.label} ({f.floor})
                </button>
              );
            })}
          </div>

          <div className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant font-medium px-1">
            Showing <strong className="text-light-on-surface dark:text-dark-on-surface">{currentFloorMeta?.label}</strong> •{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface">{floorStats.total}</strong> Classrooms
          </div>
        </div>
      ) : (
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {isDean ? (
            <div className="flex flex-wrap gap-2">
              {MIT_DEPARTMENTS.map((d) => {
                const active = d.code === activeDeptCode;
                return (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => {
                      setDeanSelectedDept(d.code);
                      setSelectedDeptClassroom(null);
                    }}
                    className={`px-3 py-1.5 rounded-DEFAULT text-body-sm font-medium border transition-colors duration-state-change ${
                      active
                        ? 'bg-primary-navy text-white border-primary-navy dark:bg-accent-teal dark:text-on-accent-teal dark:border-accent-teal'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-accent-teal'
                    }`}
                  >
                    {d.code}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface px-1">
              Department Wing:{' '}
              <span className="text-accent-teal font-semibold">
                {activeDeptMeta?.name} ({activeDeptCode})
              </span>
            </div>
          )}

          <div className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant font-medium px-1">
            Showing <strong className="text-light-on-surface dark:text-dark-on-surface">{activeDeptCode} Wing</strong> •{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface">{floorStats.total}</strong> Classrooms
          </div>
        </div>
      )}

      {/* Dynamic Floor Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg px-4 py-2.5">
          <div className="text-[11px] text-secondary-text">Total Classrooms</div>
          <div className="text-headline-md font-semibold">{floorStats.total}</div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-available/30 rounded-lg px-4 py-2.5">
          <div className="text-[11px] text-on-available-tint dark:text-available">Available</div>
          <div className="text-headline-md font-semibold text-available">{floorStats.available}</div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-occupied/30 rounded-lg px-4 py-2.5">
          <div className="text-[11px] text-on-occupied-tint dark:text-occupied">Occupied</div>
          <div className="text-headline-md font-semibold text-occupied">{floorStats.occupied}</div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-reserved/30 rounded-lg px-4 py-2.5">
          <div className="text-[11px] text-on-reserved-tint dark:text-reserved">Reserved</div>
          <div className="text-headline-md font-semibold text-reserved">{floorStats.reserved}</div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-light-surface dark:bg-dark-surface border border-maintenance/30 rounded-lg px-4 py-2.5">
          <div className="text-[11px] text-secondary-text">Under Maintenance</div>
          <div className="text-headline-md font-semibold text-maintenance">{floorStats.maintenance}</div>
        </div>
      </div>

      {/* Filters & Map Controls */}
      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Search Room */}
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={
                effectiveLayout === 'DEPT'
                  ? `Search room (e.g. ${activeDeptCode}-101)`
                  : 'Search room (e.g. ALHC-104)'
              }
              className="w-full pl-9 pr-3 py-1.5 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
            />
          </div>

          {/* Status Filter */}
          <select
            value={onlyAvailable ? 'available' : statusFilter}
            disabled={onlyAvailable}
            onChange={(e) => setStatusFilter(e.target.value as ALHCStatus | 'ALL')}
            className="px-3 py-1.5 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm disabled:opacity-50"
          >
            <option value="ALL">All Statuses</option>
            <option value="available">Available</option>
            <option value="occupied">Occupied</option>
            <option value="reserved">Reserved</option>
            <option value="maintenance">Under Maintenance</option>
          </select>

          {/* Show Only Available Toggle */}
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="rounded text-available focus:ring-available"
            />
            <span>Show only available</span>
          </label>

          {/* Reset Filters */}
          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal text-body-sm inline-flex items-center gap-1.5"
          >
            <FilterX className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        {/* Zoom & Fullscreen Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            title="Zoom Out"
            className="p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono text-mono-sm px-2 min-w-[52px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            title="Zoom In"
            className="p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Reset Map Zoom"
            className="p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Map'}
            className="p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Architectural Floor Plan */}
      {effectiveLayout === 'ALHC' ? (
        <>
          <FloorPlan
            floor={selectedFloor}
            classrooms={floorClassrooms}
            selectedClassroomId={selectedClassroom?.id || null}
            matchingIds={matchingIds}
            zoom={zoom}
            onSelectClassroom={(room) => setSelectedClassroom(room)}
            onSelectFloor={(fl) => {
              setSelectedFloor(fl);
              setSelectedClassroom(null);
            }}
          />

          {/* Right-Side Drawer (Desktop) / Bottom Sheet (Mobile) */}
          <ClassroomDetailsPanel
            classroom={selectedClassroom}
            onClose={() => setSelectedClassroom(null)}
          />
        </>
      ) : (
        <>
          <DeptFloorPlan
            departmentCode={activeDeptCode}
            departmentName={activeDeptMeta?.name || activeDeptCode}
            hodName={activeDeptMeta?.hodName}
            classrooms={deptClassrooms}
            getStatus={getDeptStatus}
            getActiveBooking={getActiveBooking}
            selectedClassroomId={selectedDeptClassroom?.id || null}
            matchingIds={matchingIds}
            zoom={zoom}
            onSelectClassroom={(room) => setSelectedDeptClassroom(room)}
          />

          <DeptClassroomDetailsPanel
            classroom={selectedDeptClassroom}
            departmentName={activeDeptMeta?.name}
            status={selectedDeptClassroom ? getDeptStatus(selectedDeptClassroom) : 'available'}
            roomBookings={
              selectedDeptClassroom
                ? bookings.filter(
                    (b) =>
                      b.classroomId === selectedDeptClassroom.id &&
                      (b.status === 'CONFIRMED' || b.status === 'PENDING_APPROVAL')
                  )
                : []
            }
            onClose={() => setSelectedDeptClassroom(null)}
          />
        </>
      )}
    </div>
  );
};

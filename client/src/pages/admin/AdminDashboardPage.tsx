import React from 'react';
import { Link } from 'react-router-dom';
import {
  DoorOpen,
  CalendarCheck,
  Wrench,
  AlertTriangle,
  ArrowRight,
  Check,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { KpiCard } from '../../components/KpiCard';
import {
  BookingStatusBadge,
  PriorityBadge,
  IssueStatusBadge,
} from '../../components/StatusBadge';
import { getTodayDateStr } from '../../utils/date';

const PIE_COLORS = ['#142D4E', '#2A9D8F', '#E9B949', '#E05252', '#8B95A5'];

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const {
    buildings,
    classrooms,
    bookings,
    issues,
    users,
    getLiveRoomStatus,
    updateBookingStatus,
  } = useData();

  const today = getTodayDateStr();
  const isHod = user?.role === 'HOD';
  const scopedIssues = isHod
    ? issues.filter((i) => i.reporterDepartmentCode === user?.departmentCode)
    : issues;
  const totalStudents = users.filter((u) => u.role === 'STUDENT').length;

  const availableNow = classrooms.filter((c) => getLiveRoomStatus(c, today) === 'AVAILABLE').length;
  const unresolvedIssues = scopedIssues.filter(
    (i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED' && i.status !== 'REJECTED'
  );
  const openIssues = unresolvedIssues.length;
  const criticalIssues = scopedIssues.filter((i) => i.priority === 'CRITICAL' && i.status !== 'CLOSED').length;
  const pendingBookings = bookings.filter((b) => b.status === 'PENDING_APPROVAL');

  const buildingChartData = buildings.map((b) => {
    const rooms = classrooms.filter((c) => c.buildingId === b.id);
    const inUse = rooms.filter((r) => {
      const s = getLiveRoomStatus(r, today);
      return s === 'OCCUPIED' || s === 'RESERVED';
    }).length;
    return {
      name: b.code,
      Total: rooms.length,
      Active: inUse,
    };
  });

  const categoryCounts: Record<string, number> = {};
  unresolvedIssues.forEach((i) => {
    const label = i.category.replace(/_/g, ' ');
    categoryCounts[label] = (categoryCounts[label] || 0) + 1;
  });
  const pieData = Object.entries(categoryCounts).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">
            {isHod
              ? `HOD Dashboard — ${user?.department} (${user?.departmentCode})`
              : `Dean Executive Dashboard — ${user?.fullName || 'Dr. Jayashree'}`}
          </h1>
          <p className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant mt-0.5">
            {isHod
              ? `Viewing classroom issues routed from ${user?.departmentCode} students & faculty.`
              : `Campus-wide oversight across all 9 MIT departments (${totalStudents} enrolled students).`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/floor-map"
            className="px-4 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-body-sm font-medium hover:border-accent-teal"
          >
            Open Floor Map
          </Link>
          <Link
            to="/admin/maintenance"
            className="px-4 py-2 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white text-body-sm font-medium"
          >
            Manage Complaints
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
        <KpiCard
          title="Available Classrooms"
          value={`${availableNow} / ${classrooms.length}`}
          subtitle="Live slot availability"
          icon={<DoorOpen className="w-5 h-5" />}
          accent="available"
        />
        <KpiCard
          title={isHod ? 'Pending Approvals' : "Today's Bookings"}
          value={isHod ? pendingBookings.length : bookings.filter((b) => b.bookingDate === today).length}
          subtitle={
            isHod
              ? `${bookings.filter((b) => b.bookingDate === today).length} bookings today`
              : `${pendingBookings.length} awaiting HOD approval`
          }
          icon={<CalendarCheck className="w-5 h-5" />}
          accent="reserved"
        />
        <KpiCard
          title="Open Maintenance"
          value={openIssues}
          subtitle={`${issues.length} total logged`}
          icon={<Wrench className="w-5 h-5" />}
          accent="teal"
        />
        <KpiCard
          title="Critical Alerts"
          value={criticalIssues}
          subtitle="Immediate SLA attention"
          icon={<AlertTriangle className="w-5 h-5" />}
          accent="occupied"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
        <div className="lg:col-span-2 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-title-md font-semibold">Classroom Utilization by Building</h2>
            <Link to="/admin/analytics" className="text-label-sm text-accent-teal hover:underline flex items-center gap-1">
              Full Analytics <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buildingChartData}>
                <XAxis dataKey="name" stroke="#758195" fontSize={12} />
                <YAxis stroke="#758195" fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="Total" fill="#D0D7E2" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Active" fill="#2A9D8F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg">
          <h2 className="text-title-md font-semibold mb-4">Issues by Category</h2>
          {pieData.length === 0 ? (
            <p className="text-body-sm text-secondary-text py-16 text-center">No unresolved issues.</p>
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={42} outerRadius={72}>
                      {pieData.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {pieData.map((entry, idx) => (
                  <div key={entry.name} className="flex items-center justify-between text-body-sm">
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-mono text-mono-sm font-semibold">{entry.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Action Queues Row */}
      <div className={`grid grid-cols-1 ${isHod ? 'lg:grid-cols-2' : ''} gap-gutter-lg`}>
        {/* Pending Booking Approvals (HOD only) */}
        {isHod && (
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-title-md font-semibold">Pending Booking Approvals</h2>
              <Link to="/admin/bookings" className="text-label-sm text-accent-teal hover:underline">
                View All
              </Link>
            </div>
            {pendingBookings.length === 0 ? (
              <p className="text-body-sm text-secondary-text py-6 text-center">No pending booking requests.</p>
            ) : (
              <div className="space-y-3">
                {pendingBookings.map((b) => {
                  const room = classrooms.find((c) => c.id === b.classroomId);
                  return (
                    <div
                      key={b.id}
                      className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                            {room?.roomCode}
                          </span>
                          <span className="font-medium text-body-md truncate">{b.title}</span>
                        </div>
                        <div className="text-body-sm text-secondary-text">
                          {b.userName} • {b.bookingDate} ({b.startTime}–{b.endTime})
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void updateBookingStatus(b.id, 'CONFIRMED')}
                          title="Approve"
                          aria-label={`Approve booking ${b.title}`}
                          className="p-1.5 rounded-DEFAULT bg-available-tint text-available hover:bg-available hover:text-white transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateBookingStatus(b.id, 'REJECTED', 'Declined by HOD')}
                          title="Reject"
                          aria-label={`Reject booking ${b.title}`}
                          className="p-1.5 rounded-DEFAULT bg-occupied-tint text-occupied hover:bg-occupied hover:text-white transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Recent Maintenance Complaints */}
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-title-md font-semibold">Recent Maintenance Complaints</h2>
            <Link to="/admin/maintenance" className="text-label-sm text-accent-teal hover:underline">
              View All
            </Link>
          </div>
          <div className="space-y-3">
            {scopedIssues.slice(0, 4).map((iss) => (
              <div
                key={iss.id}
                className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-sm font-semibold">{iss.complaintId}</span>
                    <PriorityBadge priority={iss.priority} />
                  </div>
                  <div className="text-body-sm text-light-on-surface dark:text-dark-on-surface truncate mt-1">
                    {iss.locationDescription}
                  </div>
                  <div className="text-[11px] text-secondary-text truncate mt-0.5">
                    {iss.assignedStaffName ? (
                      <span className="text-accent-teal font-medium">
                        Routed to {iss.assignedStaffName}
                      </span>
                    ) : (
                      <span className="italic">Unassigned</span>
                    )}
                  </div>
                </div>
                <IssueStatusBadge status={iss.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

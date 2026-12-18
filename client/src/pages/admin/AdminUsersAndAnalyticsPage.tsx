import React, { useState } from 'react';
import {
  Users,
  Wrench,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types';

export const AdminStaffPage: React.FC = () => {
  const { user } = useAuth();
  const { staff, users, bookings } = useData();

  const isHod = user?.role === 'HOD';
  const deptStaff = isHod && user?.departmentCode
    ? users.filter(
        (u) =>
          u.departmentCode === user.departmentCode &&
          (u.role === 'FACULTY' || u.role === 'HOD')
      )
    : [];

  return (
    <div className="space-y-6">
      {isHod && (
        <div className="space-y-4">
          <div>
            <h1 className="text-headline-lg font-semibold">
              {user?.department || user?.departmentCode} — Department Staff
            </h1>
            <p className="text-body-sm text-secondary-text mt-0.5">
              All faculty and academic staff members in the {user?.departmentCode} department.
            </p>
          </div>

          {deptStaff.length === 0 ? (
            <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 text-body-sm text-secondary-text">
              No department staff records found for {user?.departmentCode}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {deptStaff.map((member) => {
                const memberBookings = bookings.filter(
                  (b) => b.userId === member.id && b.status === 'CONFIRMED'
                ).length;
                return (
                  <div
                    key={member.id}
                    className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-navy text-white dark:bg-accent-teal dark:text-on-accent-teal flex items-center justify-center text-label-sm font-semibold shrink-0">
                          {member.avatarInitials}
                        </div>
                        <div>
                          <h3 className="text-title-md font-semibold">{member.fullName}</h3>
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-light-teal text-on-light-teal">
                            {member.role} • {member.departmentCode}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          member.isActive
                            ? 'bg-available-tint text-on-available-tint'
                            : 'bg-occupied-tint text-on-occupied-tint'
                        }`}
                      >
                        {member.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-light-outline dark:border-dark-outline text-[12px] text-secondary-text space-y-1">
                      <div>{member.email}</div>
                      {member.phone && <div>{member.phone}</div>}
                      <div className="text-light-on-surface dark:text-dark-on-surface font-medium pt-1">
                        Confirmed Bookings: {memberBookings}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div>
        <h2 className={isHod ? 'text-headline-md font-semibold' : 'text-headline-lg font-semibold'}>
          Maintenance Staff &amp; Workload
        </h2>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Monitor technician capacity, specialties, and monthly resolution metrics.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {staff.map((s) => {
          const pct = Math.round((s.activeTasks / s.maxCapacity) * 100);
          return (
            <div
              key={s.id}
              className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-title-md font-semibold">{s.fullName}</h3>
                  <p className="text-body-sm text-accent-teal font-medium">{s.specialty}</p>
                  <p className="text-[12px] text-secondary-text">{s.email}</p>
                </div>
                <Wrench className="w-5 h-5 text-primary-navy dark:text-dark-primary" />
              </div>

              <div>
                <div className="flex justify-between text-label-sm mb-1">
                  <span>Active Workload</span>
                  <span className="font-mono">
                    {s.activeTasks} / {s.maxCapacity} tasks
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      pct >= 80 ? 'bg-occupied' : pct >= 50 ? 'bg-reserved' : 'bg-available'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-light-outline dark:border-dark-outline text-body-sm">
                <div>
                  <div className="text-[11px] text-secondary-text">Completed (Month)</div>
                  <div className="font-semibold">{s.completedThisMonth} tasks</div>
                </div>
                <div>
                  <div className="text-[11px] text-secondary-text">Avg Resolution</div>
                  <div className="font-semibold">{s.avgResolutionHours} hrs</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminUsersPage: React.FC = () => {
  const { user } = useAuth();
  const { users, toggleUserActive, changeUserRole } = useData();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportMsg(null);
    setImportErr(null);
    try {
      const res = await api.importStudentsExcel(file);
      setImportMsg(
        `Processed ${res.totalProcessed} rows: ${res.importedCount} new students added, ${res.updatedCount} updated, ${res.skippedCount} skipped.`
      );
    } catch (err) {
      setImportErr(err instanceof ApiError ? err.message : 'Failed to import Excel file.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const filtered = users.filter(
    (u) =>
      (roleFilter === 'ALL' || u.role === roleFilter) &&
      (u.fullName.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        (u.regNumber || '').toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Students &amp; User Directory</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Dean oversight of all enrolled students, HODs, faculty, and repair staff.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as UserRole | 'ALL')}
            className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
          >
            <option value="ALL">All Roles</option>
            <option value="STUDENT">Students Only</option>
            <option value="HOD">HODs (9 Depts)</option>
            <option value="FACULTY">Faculty</option>
            <option value="MAINTENANCE_STAFF">Staff (Repairs)</option>
            <option value="DEAN">Dean</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or reg no..."
            className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm w-full sm:w-64"
          />
        </div>
      </div>

      {user?.role === 'DEAN' && (
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-title-md font-semibold flex items-center gap-2">
              <Upload className="w-4 h-4 text-accent-teal" />
              Annual Student Roster Import (Excel / CSV)
            </h2>
            <p className="text-body-sm text-secondary-text mt-0.5">
              Upload an Excel sheet with columns: <span className="font-mono">roll number</span>,{' '}
              <span className="font-mono">student name</span>, <span className="font-mono">department</span>.
            </p>
            {importMsg && <p className="text-body-sm text-available-tint mt-1.5 font-medium">{importMsg}</p>}
            {importErr && <p className="text-body-sm text-occupied-tint mt-1.5 font-medium">{importErr}</p>}
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium cursor-pointer hover:opacity-90 shrink-0">
            <Upload className="w-4 h-4" />
            {importing ? 'Importing...' : 'Upload Student Excel'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>
      )}

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline dark:border-dark-outline text-label-sm text-secondary-text">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Department</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline dark:divide-dark-outline text-body-sm">
            {filtered.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-primary-navy text-white flex items-center justify-center text-[11px] font-semibold">
                      {u.avatarInitials}
                    </div>
                    <div>
                      <div className="font-medium">{u.fullName}</div>
                      <div className="text-[12px] text-secondary-text">
                        {u.regNumber ? `Reg: ${u.regNumber} • ` : ''}{u.email}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4">
                  {u.department || '—'} {u.departmentCode ? `(${u.departmentCode})` : ''}
                </td>
                <td className="py-3 px-4">
                  <select
                    value={u.role}
                    onChange={(e) => changeUserRole(u.id, e.target.value as UserRole)}
                    className="px-2 py-1 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-[12px]"
                  >
                    <option value="DEAN">DEAN</option>
                    <option value="HOD">HOD</option>
                    <option value="FACULTY">FACULTY</option>
                    <option value="MAINTENANCE_STAFF">MAINTENANCE_STAFF</option>
                    <option value="STUDENT">STUDENT</option>
                  </select>
                </td>
                <td className="py-3 px-4">
                  {u.isActive ? (
                    <span className="inline-flex items-center gap-1 text-available text-label-sm font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-occupied text-label-sm font-medium">
                      <XCircle className="w-3.5 h-3.5" /> Inactive
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleUserActive(u.id)}
                    className="px-3 py-1 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-[12px] hover:border-accent-teal"
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AdminAnalyticsPage: React.FC = () => {
  const { issues, bookings, classrooms } = useData();

  const weeklyTrend = [
    { day: 'Mon', Bookings: 18, Issues: 3 },
    { day: 'Tue', Bookings: 24, Issues: 5 },
    { day: 'Wed', Bookings: 21, Issues: 2 },
    { day: 'Thu', Bookings: 27, Issues: 4 },
    { day: 'Fri', Bookings: 19, Issues: 3 },
  ];

  const prioData = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((p) => ({
    priority: p,
    count: issues.filter((i) => i.priority === p).length,
  }));

  const exportCsv = () => {
    const rows = [
      ['ComplaintID', 'Location', 'Category', 'Priority', 'Status'],
      ...issues.map((i) => [i.complaintId, i.locationDescription, i.category, i.priority, i.status]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campus360-maintenance-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Analytics &amp; Reports</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Weekly space utilization, maintenance SLA trends, and exportable audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium inline-flex items-center gap-2"
        >
          <Download className="w-4 h-4" />
          Export CSV Report
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
          <div className="text-label-sm text-secondary-text">Total Rooms Managed</div>
          <div className="text-display-lg font-semibold mt-1">{classrooms.length}</div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
          <div className="text-label-sm text-secondary-text">Total Reservations</div>
          <div className="text-display-lg font-semibold mt-1">{bookings.length}</div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
          <div className="text-label-sm text-secondary-text">Resolution Rate</div>
          <div className="text-display-lg font-semibold text-available mt-1">92%</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
          <h2 className="text-title-md font-semibold mb-4">Weekly Bookings vs Reported Issues</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyTrend}>
                <XAxis dataKey="day" stroke="#758195" fontSize={12} />
                <YAxis stroke="#758195" fontSize={12} />
                <Tooltip />
                <Line type="monotone" dataKey="Bookings" stroke="#142D4E" strokeWidth={2.5} />
                <Line type="monotone" dataKey="Issues" stroke="#2A9D8F" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
          <h2 className="text-title-md font-semibold mb-4">Complaints by Priority</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prioData}>
                <XAxis dataKey="priority" stroke="#758195" fontSize={12} />
                <YAxis stroke="#758195" fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#2A9D8F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

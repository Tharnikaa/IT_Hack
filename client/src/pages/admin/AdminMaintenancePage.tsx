import React, { useState } from 'react';
import {
  Search,
  Sparkles,
  UserCheck,
  CheckCircle2,
  X,
  Clock,
} from 'lucide-react';
import { doesIssueMatchStaffSpecialty, useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { IssuePriority, IssueStatus, MaintenanceIssue } from '../../types';
import { IssueStatusBadge, PriorityBadge } from '../../components/StatusBadge';
import { MIT_DEPARTMENTS } from '../../data/mockData';

export const AdminMaintenancePage: React.FC = () => {
  const { issues, staff, assignStaffToIssue, updateIssueStatus, reviewSpamIssue } = useData();
  const { user } = useAuth();

  const isHod = user?.role === 'HOD';
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'SPAM'>('QUEUE');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<IssueStatus | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | 'ALL'>('ALL');
  const [selectedIssue, setSelectedIssue] = useState<MaintenanceIssue | null>(null);
  const [assignStaffId, setAssignStaffId] = useState(staff[0]?.id || '');

  const spamQueue = issues
    .filter((iss) => (isHod ? iss.reporterDepartmentCode === user?.departmentCode : true))
    .filter((iss) => iss.spamStatus === 'QUARANTINED' || iss.spamStatus === 'FLAGGED')
    .sort((a, b) => {
      if (a.spamStatus === 'QUARANTINED' && b.spamStatus !== 'QUARANTINED') return -1;
      if (a.spamStatus !== 'QUARANTINED' && b.spamStatus === 'QUARANTINED') return 1;
      return (b.spamScore ?? 0) - (a.spamScore ?? 0);
    });

  const filtered = issues
    .filter((iss) => !iss.spamStatus || iss.spamStatus === 'CLEAN' || iss.spamStatus === 'FLAGGED')
    .filter((iss) => (isHod ? iss.reporterDepartmentCode === user?.departmentCode : true))
    .filter((iss) => (deptFilter === 'ALL' ? true : iss.reporterDepartmentCode === deptFilter))
    .filter((iss) => {
      const matchStatus = statusFilter === 'ALL' || iss.status === statusFilter;
      const matchPrio = priorityFilter === 'ALL' || iss.priority === priorityFilter;
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        iss.complaintId.toLowerCase().includes(q) ||
        iss.locationDescription.toLowerCase().includes(q) ||
        iss.description.toLowerCase().includes(q);
      return matchStatus && matchPrio && matchSearch;
    });

  const activeIssue = selectedIssue
    ? issues.find((i) => i.id === selectedIssue.id) || selectedIssue
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">
          {isHod
            ? `${user?.departmentCode} Department Complaints`
            : 'All Campus Maintenance Complaints'}
        </h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          {isHod
            ? `Issues reported by ${user?.department} students & faculty routed exclusively to ${user?.fullName}.`
            : 'Campus-wide complaints across all 9 MIT departments with HOD routing visibility.'}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-light-outline dark:border-dark-outline">
        <button
          type="button"
          onClick={() => setActiveTab('QUEUE')}
          className={`px-4 py-2 text-body-sm font-medium border-b-2 transition-colors ${
            activeTab === 'QUEUE'
              ? 'border-accent-teal text-accent-teal'
              : 'border-transparent text-secondary-text hover:text-light-on-surface'
          }`}
        >
          Maintenance Queue ({filtered.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('SPAM')}
          className={`px-4 py-2 text-body-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 ${
            activeTab === 'SPAM'
              ? 'border-accent-teal text-accent-teal'
              : 'border-transparent text-secondary-text hover:text-light-on-surface'
          }`}
        >
          Spam Review
          {spamQueue.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-reserved-tint text-reserved">
              {spamQueue.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'SPAM' ? (
        <div className="space-y-3">
          {spamQueue.length === 0 ? (
            <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-8 text-center text-body-sm text-secondary-text">
              No flagged or quarantined reports awaiting review.
            </div>
          ) : (
            spamQueue.map((iss) => (
              <div
                key={iss.id}
                className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-mono-sm font-semibold text-primary-navy dark:text-dark-primary">
                      {iss.complaintId}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        iss.spamStatus === 'QUARANTINED'
                          ? 'bg-occupied-tint text-occupied'
                          : 'bg-reserved-tint text-reserved'
                      }`}
                    >
                      {iss.spamStatus} ({((iss.spamScore ?? 0) * 100).toFixed(0)}%)
                    </span>
                    <span className="text-[12px] text-secondary-text">
                      by {iss.reportedByName} ({iss.reporterDepartmentCode || 'MIT'})
                    </span>
                  </div>
                  <div className="font-medium text-body-sm">{iss.description}</div>
                  {iss.spamReasons && Object.keys(iss.spamReasons).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {Object.entries(iss.spamReasons).map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low text-[11px] font-mono text-secondary-text"
                        >
                          {k}: {v > 0 ? `+${v}` : v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => reviewSpamIssue(iss.id, 'NOT_SPAM', user?.fullName || 'Admin')}
                    className="px-3 py-1.5 rounded-DEFAULT bg-available-tint text-available hover:bg-available hover:text-white text-[12px] font-medium"
                  >
                    Approve (Not Spam)
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewSpamIssue(iss.id, 'SPAM', user?.fullName || 'Admin')}
                    className="px-3 py-1.5 rounded-DEFAULT bg-occupied-tint text-occupied hover:bg-occupied hover:text-white text-[12px] font-medium"
                  >
                    Confirm Spam
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Complaint ID (CMP-2026-...) or location..."
            className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
          />
        </div>
        {!isHod && (
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
          >
            <option value="ALL">All Departments</option>
            {MIT_DEPARTMENTS.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        )}
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as IssuePriority | 'ALL')}
          className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
        >
          <option value="ALL">All Priorities</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as IssueStatus | 'ALL')}
          className="px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-body-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="ASSIGNED">Assigned</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline dark:border-dark-outline text-label-sm text-secondary-text">
              <th className="py-3 px-4">Complaint ID</th>
              <th className="py-3 px-4">Location &amp; Category</th>
              <th className="py-3 px-4">Priority</th>
              <th className="py-3 px-4">Assigned Staff</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline dark:divide-dark-outline text-body-sm">
            {filtered.map((iss) => (
              <tr key={iss.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                <td className="py-3 px-4">
                  <div className="font-mono text-mono-sm font-semibold text-primary-navy dark:text-dark-primary">
                    {iss.complaintId}
                  </div>
                  <div className="text-[11px] text-secondary-text">
                    {iss.reportedByName} ({iss.reporterDepartmentCode || 'MIT'})
                  </div>
                  {iss.routedToHodName && (
                    <div className="text-[10px] text-accent-teal">HOD: {iss.routedToHodName}</div>
                  )}
                </td>
                <td className="py-3 px-4">
                  <div className="font-medium">{iss.locationDescription}</div>
                  <div className="flex items-center gap-1.5 text-[12px] text-secondary-text mt-0.5">
                    <span>{iss.category.replace(/_/g, ' ')}</span>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <PriorityBadge priority={iss.priority} />
                </td>
                <td className="py-3 px-4">
                  {iss.assignedStaffName ? (
                    <div>
                      <div className="font-medium text-light-on-surface dark:text-dark-on-surface">
                        {iss.assignedStaffName}
                      </div>
                      <div className="text-[11px] text-accent-teal">
                        {staff.find((s) => s.id === iss.assignedStaffId)?.specialty.replace(/_/g, ' ') ||
                          'Assigned Technician'}
                      </div>
                    </div>
                  ) : (
                    <span className="text-secondary-text italic">Unassigned</span>
                  )}
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1.5">
                    <IssueStatusBadge status={iss.status} />
                    {iss.spamStatus === 'FLAGGED' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-reserved-tint text-reserved">
                        Possible spam
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      const matchingStaff = staff.filter((s) =>
                        doesIssueMatchStaffSpecialty(iss, s)
                      );
                      setSelectedIssue(iss);
                      setAssignStaffId(iss.assignedStaffId || matchingStaff[0]?.id || '');
                    }}
                    className="px-3 py-1.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal text-[12px] font-medium"
                  >
                    Manage
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}

      {/* Complaint Details & Staff Allocation Modal */}
      {activeIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-deep-navy/50 p-4">
          <div className="w-full max-w-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-light-outline dark:border-dark-outline">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                    {activeIssue.complaintId}
                  </span>
                  <PriorityBadge priority={activeIssue.priority} />
                  <IssueStatusBadge status={activeIssue.status} />
                </div>
                <h2 className="text-headline-md font-semibold mt-1">{activeIssue.locationDescription}</h2>
              </div>
              <button type="button" onClick={() => setSelectedIssue(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-body-sm">
              <div className="font-medium">Problem Description</div>
              <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low dark:bg-dark-surface-container p-3 rounded-DEFAULT">
                {activeIssue.description}
              </p>
              {activeIssue.aiSummary && (
                <div className="flex items-start gap-2 p-3 rounded-DEFAULT bg-light-teal/40 dark:bg-accent-teal/10 border border-accent-teal/30 text-[12px]">
                  <Sparkles className="w-4 h-4 text-accent-teal shrink-0 mt-0.5" />
                  <div>
                    <strong>AI Classification:</strong>{' '}
                    {activeIssue.aiSummary}
                  </div>
                </div>
              )}
            </div>

            {/* Routing & Assignment Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-DEFAULT bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-body-sm">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-secondary-text font-semibold">
                  Department Routing
                </div>
                <div className="font-medium mt-0.5">
                  {activeIssue.routedToHodName ||
                    (activeIssue.reporterDepartmentCode
                      ? `${activeIssue.reporterDepartmentCode} Department HOD`
                      : 'Campus Admin')}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-secondary-text font-semibold">
                  Assigned Staff
                </div>
                <div className="font-medium mt-0.5">
                  {activeIssue.assignedStaffName ? (
                    <span className="text-accent-teal">
                      {activeIssue.assignedStaffName}
                      {staff.find((s) => s.id === activeIssue.assignedStaffId)?.specialty
                        ? ` (${staff.find((s) => s.id === activeIssue.assignedStaffId)?.specialty.replace(/_/g, ' ')})`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-secondary-text italic">Unassigned</span>
                  )}
                </div>
              </div>
            </div>

            {/* Assign Staff */}
            {activeIssue.status !== 'CLOSED' && (
              <div className="p-4 rounded-DEFAULT border border-light-outline dark:border-dark-outline space-y-3">
                <div className="text-title-md font-semibold flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-accent-teal" />
                  Staff Allocation
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={assignStaffId}
                    onChange={(e) => setAssignStaffId(e.target.value)}
                    aria-label="Select maintenance staff to assign"
                    className="flex-1 px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  >
                    {staff.filter((s) => doesIssueMatchStaffSpecialty(activeIssue, s)).length === 0 ? (
                      <option value="">No matching expertise staff available</option>
                    ) : (
                      staff
                        .filter((s) => doesIssueMatchStaffSpecialty(activeIssue, s))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName} — {s.specialty} ({s.activeTasks}/{s.maxCapacity} active)
                          </option>
                        ))
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={!assignStaffId}
                    onClick={() => void assignStaffToIssue(activeIssue.id, assignStaffId, user?.fullName || 'Admin')}
                    className="px-4 py-2 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy disabled:opacity-50 text-white text-body-sm font-medium"
                  >
                    Assign Staff
                  </button>
                </div>

                {activeIssue.status === 'RESOLVED' && (
                  <button
                    type="button"
                    onClick={() =>
                      void updateIssueStatus(
                        activeIssue.id,
                        'CLOSED',
                        user?.fullName || 'Admin',
                        'Verified and closed by Admin.'
                      )
                    }
                    className="w-full py-2 rounded-DEFAULT bg-available text-white text-body-sm font-medium flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Verify &amp; Close Complaint
                  </button>
                )}
              </div>
            )}

            {/* Status Timeline */}
            <div>
              <div className="text-title-md font-semibold mb-3">Status History Timeline</div>
              <div className="space-y-3 border-l-2 border-light-outline dark:border-dark-outline pl-4 ml-2">
                {activeIssue.history.map((h) => (
                  <div key={h.id} className="relative">
                    <span className="w-2.5 h-2.5 rounded-full bg-accent-teal absolute -left-[21px] top-1.5" />
                    <div className="flex items-center gap-2">
                      <span className="text-label-sm font-semibold">{h.status}</span>
                      <span className="text-[11px] text-secondary-text inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(h.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-body-sm text-secondary-text">{h.note} — {h.changedBy}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

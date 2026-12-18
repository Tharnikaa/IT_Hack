import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wrench,
  CheckSquare,
  ClipboardList,
  X,
  Upload,
} from 'lucide-react';
import { isTaskForStaff, useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { KpiCard } from '../../components/KpiCard';
import { IssueStatusBadge, PriorityBadge } from '../../components/StatusBadge';
import { IssueStatus, MaintenanceIssue } from '../../types';

export const StaffDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { issues, staff } = useData();

  const staffProfile = staff.find((s) => s.userId === user?.id) || staff[0];
  const myTasks = staffProfile ? issues.filter((i) => isTaskForStaff(i, staffProfile)) : issues;
  const active = myTasks.filter((i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED');
  const completed = myTasks.filter((i) => i.status === 'RESOLVED' || i.status === 'CLOSED');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-headline-lg font-semibold">Maintenance Staff Dashboard</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            {staffProfile?.fullName || user?.fullName || 'Maintenance Staff'} •{' '}
            {(staffProfile?.specialty || 'General').replace(/_/g, ' ')}
          </p>
        </div>
        <Link
          to="/staff/tasks"
          className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium inline-flex items-center gap-2"
        >
          <ClipboardList className="w-4 h-4" />
          Open Task Queue
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <KpiCard
          title="Assigned Active Tasks"
          value={active.length}
          subtitle={`Capacity: ${staffProfile?.maxCapacity || 5} max`}
          icon={<Wrench className="w-5 h-5" />}
          accent="teal"
        />
        <KpiCard
          title="Completed Tasks"
          value={completed.length}
          subtitle="Verified repairs"
          icon={<CheckSquare className="w-5 h-5" />}
          accent="available"
        />
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-title-md font-semibold">Priority Work Queue</h2>
          <Link to="/staff/tasks" className="text-label-sm text-accent-teal hover:underline">
            Update Statuses
          </Link>
        </div>
        <div className="space-y-3">
          {active.map((iss) => (
            <div
              key={iss.id}
              className="p-3 rounded-DEFAULT border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                    {iss.complaintId}
                  </span>
                  <PriorityBadge priority={iss.priority} />
                  <span className="px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-[11px] font-medium text-secondary-text">
                    {(iss.aiPredictedCategory || iss.category).replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-medium mt-1">{iss.locationDescription}</div>
                <div className="text-body-sm text-secondary-text">{iss.description}</div>
              </div>
              <IssueStatusBadge status={iss.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const StaffTasksPage: React.FC<{ completedOnly?: boolean }> = ({
  completedOnly = false,
}) => {
  const { user } = useAuth();
  const { issues, staff, updateIssueStatus } = useData();

  const staffProfile = staff.find((s) => s.userId === user?.id) || staff[0];
  const myTasks = (staffProfile ? issues.filter((i) => isTaskForStaff(i, staffProfile)) : issues)
    .filter((i) =>
      completedOnly
        ? i.status === 'RESOLVED' || i.status === 'CLOSED'
        : i.status !== 'RESOLVED' && i.status !== 'CLOSED'
    );

  const [editingTask, setEditingTask] = useState<MaintenanceIssue | null>(null);
  const [nextStatus, setNextStatus] = useState<IssueStatus>('IN_PROGRESS');
  const [note, setNote] = useState('');
  const [repairImages, setRepairImages] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRepairImages([reader.result]);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    setActionError(null);
    const res = await updateIssueStatus(
      editingTask.id,
      nextStatus,
      user?.fullName || staffProfile?.fullName || 'Staff',
      note || `Status updated to ${nextStatus}`,
      repairImages
    );
    if (!res.ok) {
      setActionError(res.error || 'Failed to update task status.');
      return;
    }
    setEditingTask(null);
    setNote('');
    setRepairImages([]);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">
          {completedOnly ? 'Completed Maintenance Tasks' : 'My Assigned Tasks'}
        </h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          {completedOnly
            ? 'Archive of resolved and closed repair jobs.'
            : 'Update repair progress, attach completion photos, and resolve tickets.'}
        </p>
      </div>

      {myTasks.length === 0 ? (
        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-12 text-center text-secondary-text">
          No tasks in this view.
        </div>
      ) : (
        <div className="space-y-3">
          {myTasks.map((iss) => (
            <div
              key={iss.id}
              className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-mono-sm font-semibold text-accent-teal">
                    {iss.complaintId}
                  </span>
                  <PriorityBadge priority={iss.priority} />
                  <IssueStatusBadge status={iss.status} />
                </div>
                <div className="font-semibold">{iss.locationDescription}</div>
                <p className="text-body-sm text-secondary-text">{iss.description}</p>
                {iss.resolutionNotes && (
                  <p className="text-body-sm text-available">
                    Resolution: {iss.resolutionNotes}
                  </p>
                )}
              </div>

              {!completedOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTask(iss);
                    setNextStatus(iss.status === 'ASSIGNED' ? 'IN_PROGRESS' : 'RESOLVED');
                  }}
                  className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium shrink-0 self-start sm:self-center"
                >
                  Update Status
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editingTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Update maintenance status"
          className="fixed inset-0 z-50 flex items-center justify-center bg-deep-navy/50 p-4"
        >
          <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline dark:border-dark-outline">
              <div>
                <span className="font-mono text-mono-sm text-accent-teal">{editingTask.complaintId}</span>
                <h2 className="text-headline-md font-semibold">Update Maintenance Status</h2>
              </div>
              <button
                type="button"
                aria-label="Close status update dialog"
                onClick={() => setEditingTask(null)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionError && (
              <div
                role="alert"
                className="mb-3 p-2.5 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
              >
                {actionError}
              </div>
            )}

            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="block text-label-sm font-medium mb-1">New Status</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as IssueStatus)}
                  className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                >
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="ON_HOLD">On Hold (Awaiting Parts)</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </div>
              <div>
                <label className="block text-label-sm font-medium mb-1">Work / Resolution Notes</label>
                <textarea
                  rows={3}
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Describe parts replaced or diagnostic findings..."
                  className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                />
              </div>
              <div>
                <label className="block text-label-sm font-medium mb-1">Repair Completion Photo (optional)</label>
                <label className="flex items-center justify-center gap-2 p-3 rounded-DEFAULT border border-dashed border-light-outline-variant cursor-pointer text-body-sm text-secondary-text">
                  <Upload className="w-4 h-4" />
                  <span>{repairImages.length > 0 ? 'Photo attached' : 'Upload repair photo'}</span>
                  <input type="file" accept="image/*" onChange={handlePhoto} className="hidden" />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-4 py-2 rounded-DEFAULT border border-light-outline text-body-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
                >
                  Save Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

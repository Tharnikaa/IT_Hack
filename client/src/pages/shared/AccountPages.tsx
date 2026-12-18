import React, { useState } from 'react';
import {
  Bell,
  CheckCheck,
  Sun,
  Moon,
  HelpCircle,
  CheckCircle2,
  Mail,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const { notifications, markNotificationRead, markAllNotificationsRead } = useData();

  const visibleNotifications =
    user?.role === 'DEAN' || !user?.departmentCode
      ? notifications
      : notifications.filter(
          (n) => !n.departmentCode || n.departmentCode === user.departmentCode
        );

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-headline-lg font-semibold">Notification Center</h1>
          <p className="text-body-sm text-secondary-text mt-0.5">
            Real-time alerts for bookings, assignments, and critical SLAs.
          </p>
        </div>
        <button
          type="button"
          onClick={markAllNotificationsRead}
          className="px-3 py-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-body-sm font-medium inline-flex items-center gap-1.5 hover:border-accent-teal"
        >
          <CheckCheck className="w-4 h-4 text-accent-teal" />
          Mark all read
        </button>
      </div>

      <div className="space-y-2.5">
        {visibleNotifications.length === 0 ? (
          <div className="p-6 rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-body-sm text-secondary-text">
            No notifications for {user?.departmentCode || 'your account'}.
          </div>
        ) : (
          visibleNotifications.map((n) => (
          <div
            key={n.id}
            onClick={() => markNotificationRead(n.id)}
            className={`p-4 rounded-lg border cursor-pointer transition-colors flex items-start justify-between gap-3 ${
              n.isRead
                ? 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
                : 'bg-light-teal/40 dark:bg-accent-teal/10 border-accent-teal/40'
            }`}
          >
            <div className="flex items-start gap-3">
              <Bell className={`w-4 h-4 mt-1 ${n.isRead ? 'text-secondary-text' : 'text-accent-teal'}`} />
              <div>
                <div className="font-medium">{n.title}</div>
                <div className="text-body-sm text-secondary-text mt-0.5">{n.message}</div>
                <div className="text-[11px] text-secondary-text mt-1">
                  {new Date(n.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
            {!n.isRead && <span className="w-2 h-2 rounded-full bg-accent-teal mt-2 shrink-0" />}
          </div>
        ))
        )}
      </div>
    </div>
  );
};

export const ProfilePage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saved, setSaved] = useState(false);

  if (!user) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({ fullName, department, phone });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">User Profile</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Manage your Campus360 identity and contact details.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 space-y-4"
      >
        <div className="flex items-center gap-4 pb-4 border-b border-light-outline dark:border-dark-outline">
          <div className="w-14 h-14 rounded-full bg-primary-navy text-white flex items-center justify-center text-headline-md font-semibold">
            {user.avatarInitials}
          </div>
          <div>
            <div className="text-title-md font-semibold">{user.fullName}</div>
            <div className="text-body-sm text-accent-teal font-medium">{user.role.replace('_', ' ')}</div>
            <div className="text-[12px] text-secondary-text">{user.email}</div>
          </div>
        </div>

        <div>
          <label className="block text-label-sm font-medium mb-1">Full Name</label>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>
        <div>
          <label className="block text-label-sm font-medium mb-1">Department</label>
          <input
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>
        <div>
          <label className="block text-label-sm font-medium mb-1">Phone</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          />
        </div>

        {saved && (
          <div className="p-2.5 rounded-DEFAULT bg-available-tint text-on-available-tint text-body-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-available" />
            Profile updated!
          </div>
        )}

        <button
          type="submit"
          className="px-4 py-2 rounded-DEFAULT bg-primary-navy text-white text-body-sm font-medium"
        >
          Save Profile
        </button>
      </form>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Settings</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Customize appearance, campus timezone, and notification preferences.
        </p>
      </div>

      <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-6 space-y-6">
        <div>
          <div className="text-title-md font-semibold mb-2">Appearance</div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`p-3 rounded-DEFAULT border flex items-center gap-2 text-body-sm font-medium ${
                theme === 'light'
                  ? 'border-accent-teal bg-light-teal/40 text-on-light-teal'
                  : 'border-light-outline dark:border-dark-outline'
              }`}
            >
              <Sun className="w-4 h-4" /> Light Mode
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`p-3 rounded-DEFAULT border flex items-center gap-2 text-body-sm font-medium ${
                theme === 'dark'
                  ? 'border-accent-teal bg-accent-teal/20 text-dark-secondary'
                  : 'border-light-outline dark:border-dark-outline'
              }`}
            >
              <Moon className="w-4 h-4" /> Dark Mode
            </button>
          </div>
        </div>

        <div>
          <label className="block text-title-md font-semibold mb-2">Campus Timezone</label>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
          >
            <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+05:30)</option>
            <option value="UTC">UTC</option>
          </select>
        </div>

        <label className="flex items-center justify-between pt-2 border-t border-light-outline dark:border-dark-outline cursor-pointer">
          <div>
            <div className="font-medium text-body-md">Email &amp; In-App Alerts</div>
            <div className="text-body-sm text-secondary-text">
              Receive updates on booking approvals and maintenance status changes.
            </div>
          </div>
          <input
            type="checkbox"
            checked={emailAlerts}
            onChange={(e) => setEmailAlerts(e.target.checked)}
            className="rounded text-accent-teal focus:ring-accent-teal"
          />
        </label>
      </div>
    </div>
  );
};

export const HelpSupportPage: React.FC = () => {
  const faqs = [
    {
      q: 'How does Campus360 prevent double bookings?',
      a: 'All reservations are validated against existing confirmed slots in the same classroom and time window before confirmation.',
    },
    {
      q: 'How are maintenance issues prioritized?',
      a: 'Safety hazards are automatically marked Critical, room-blocking faults as High, and AI classification assigns the appropriate category and technician.',
    },
    {
      q: 'Can students book classrooms directly?',
      a: 'Students can explore live room availability and submit reservation requests, which enter the Admin approval queue.',
    },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-headline-lg font-semibold">Help &amp; Support</h1>
        <p className="text-body-sm text-secondary-text mt-0.5">
          Documentation, FAQs, and MIT Campus Operations contact details.
        </p>
      </div>

      <div className="space-y-3">
        {faqs.map((item) => (
          <div
            key={item.q}
            className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-5"
          >
            <div className="flex items-center gap-2 font-semibold text-title-md">
              <HelpCircle className="w-4 h-4 text-accent-teal" />
              {item.q}
            </div>
            <p className="text-body-sm text-secondary-text mt-2">{item.a}</p>
          </div>
        ))}
      </div>

      <div className="bg-primary-navy text-white rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-title-md font-semibold">Need Urgent Campus Assistance?</div>
          <div className="text-body-sm text-white/75 mt-0.5">
            MIT Campus Operations Desk • Mon–Sat, 7:00 AM – 9:00 PM
          </div>
        </div>
        <a
          href="mailto:ops@campus360.edu"
          className="px-4 py-2 rounded-DEFAULT bg-accent-teal text-on-accent-teal font-medium text-body-sm inline-flex items-center gap-2 self-start sm:self-center"
        >
          <Mail className="w-4 h-4" />
          ops@campus360.edu
        </a>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Compass,
  Building2,
  LayoutDashboard,
  Map,
  DoorOpen,
  CalendarCheck,
  Wrench,
  Users,
  BarChart3,
  ClipboardList,
  PlusCircle,
  CheckSquare,
  Bell,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  User as UserIcon,
  Settings,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Layers,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getVisibleNotifications, useData } from '../context/DataContext';
import { UserRole } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

const ROLE_NAV: Record<UserRole, { group: string; items: NavItem[] }[]> = {
  DEAN: [
    {
      group: 'Dean Overview',
      items: [
        { label: 'Dean Dashboard', to: '/admin', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Floor Maps', to: '/floor-map', icon: <Map className="w-4 h-4" /> },
        { label: 'Analytics & Reports', to: '/admin/analytics', icon: <BarChart3 className="w-4 h-4" /> },
      ],
    },
    {
      group: 'Spaces & Bookings',
      items: [
        { label: 'Classrooms', to: '/admin/classrooms', icon: <DoorOpen className="w-4 h-4" /> },
        { label: 'Buildings & Floors', to: '/admin/buildings', icon: <Layers className="w-4 h-4" /> },
        { label: 'All Bookings', to: '/admin/bookings', icon: <CalendarCheck className="w-4 h-4" /> },
      ],
    },
    {
      group: 'Complaints & Directory',
      items: [
        { label: 'All Dept Complaints', to: '/admin/maintenance', icon: <Wrench className="w-4 h-4" /> },
        { label: 'Staff & Allocation', to: '/admin/staff', icon: <UserCheck className="w-4 h-4" /> },
        { label: 'Students & Users', to: '/admin/users', icon: <Users className="w-4 h-4" /> },
      ],
    },
  ],
  HOD: [
    {
      group: 'Department HOD',
      items: [
        { label: 'HOD Dashboard', to: '/admin', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Dept Complaints', to: '/admin/maintenance', icon: <Wrench className="w-4 h-4" /> },
        { label: 'Floor Maps', to: '/floor-map', icon: <Map className="w-4 h-4" /> },
      ],
    },
    {
      group: 'Bookings & Staff',
      items: [
        { label: 'All Bookings', to: '/admin/bookings', icon: <CalendarCheck className="w-4 h-4" /> },
        { label: 'Staff & Allocation', to: '/admin/staff', icon: <UserCheck className="w-4 h-4" /> },
        { label: 'Book a Classroom', to: '/faculty/book', icon: <PlusCircle className="w-4 h-4" /> },
      ],
    },
  ],
  FACULTY: [
    {
      group: 'Workspace',
      items: [
        { label: 'Faculty Dashboard', to: '/faculty', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Interactive Floor Map', to: '/floor-map', icon: <Map className="w-4 h-4" /> },
        { label: 'Explore Classrooms', to: '/faculty/explore', icon: <DoorOpen className="w-4 h-4" /> },
      ],
    },
    {
      group: 'Reservations & Issues',
      items: [
        { label: 'Book a Classroom', to: '/faculty/book', icon: <PlusCircle className="w-4 h-4" /> },
        { label: 'My Bookings', to: '/faculty/bookings', icon: <CalendarCheck className="w-4 h-4" /> },
        { label: 'Report Issue', to: '/student/report', icon: <Wrench className="w-4 h-4" /> },
      ],
    },
  ],
  STUDENT: [
    {
      group: 'Campus',
      items: [
        { label: 'Student Dashboard', to: '/student', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Campus Explorer & Map', to: '/floor-map', icon: <Map className="w-4 h-4" /> },
      ],
    },
    {
      group: 'Maintenance',
      items: [
        { label: 'Report Issue', to: '/student/report', icon: <PlusCircle className="w-4 h-4" /> },
        { label: 'My Reported Issues', to: '/student/issues', icon: <ClipboardList className="w-4 h-4" /> },
      ],
    },
  ],
  MAINTENANCE_STAFF: [
    {
      group: 'Operations',
      items: [
        { label: 'Staff Dashboard', to: '/staff', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'My Assigned Tasks', to: '/staff/tasks', icon: <ClipboardList className="w-4 h-4" /> },
        { label: 'Completed Tasks', to: '/staff/completed', icon: <CheckSquare className="w-4 h-4" /> },
      ],
    },
  ],
};

const SHARED_NAV: NavItem[] = [
  { label: 'Notifications', to: '/notifications', icon: <Bell className="w-4 h-4" /> },
  { label: 'Profile', to: '/profile', icon: <UserIcon className="w-4 h-4" /> },
  { label: 'Settings', to: '/settings', icon: <Settings className="w-4 h-4" /> },
  { label: 'Help & Support', to: '/help', icon: <HelpCircle className="w-4 h-4" /> },
];

export const AppShell: React.FC = () => {
  const { user, logout, loginAsRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notifications } = useData();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  if (!user) return null;

  const visibleNotifications = getVisibleNotifications(notifications, user);

  const unreadCount = visibleNotifications.filter((n) => !n.isRead).length;
  const navGroups = ROLE_NAV[user.role];

  const handleRoleQuickSwitch = async (role: UserRole) => {
    const res = await loginAsRole(role);
    if (!res.ok) return;
    const home: Record<UserRole, string> = {
      DEAN: '/admin',
      HOD: '/admin',
      FACULTY: '/faculty',
      STUDENT: '/student',
      MAINTENANCE_STAFF: '/staff',
    };
    navigate(home[role]);
  };

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-deep-navy/40 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-light-surface dark:bg-dark-surface border-r border-light-outline dark:border-dark-outline flex flex-col justify-between transition-all duration-surface-enter shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex flex-col gap-gutter-lg p-gutter-lg overflow-y-auto">
          {/* Brand */}
          <div className="flex items-center justify-between gap-gutter-sm pb-gutter-md border-b border-light-outline dark:border-dark-outline">
            <div className="flex items-center gap-gutter-md min-w-0">
              <div className="w-9 h-9 rounded-DEFAULT bg-primary-navy text-light-on-primary flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-accent-teal" />
              </div>
              {!collapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface leading-none truncate">
                    Campus360
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 truncate">
                    MIT Campus
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1 rounded-DEFAULT text-light-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex p-1 rounded-DEFAULT text-light-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Campus Pill */}
          {!collapsed && (
            <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-DEFAULT bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline">
              <Building2 className="w-4 h-4 text-accent-teal shrink-0" />
              <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface truncate">
                MIT Main Campus
              </span>
            </div>
          )}

          {/* Role Nav Groups */}
          <nav aria-label="Main navigation" className="flex flex-col gap-gutter-lg">
            {navGroups.map((group) => (
              <div key={group.group} className="flex flex-col gap-1">
                {!collapsed && (
                  <span className="px-gutter-sm text-[11px] uppercase tracking-wider font-semibold text-secondary-text dark:text-dark-on-surface-variant mb-1">
                    {group.group}
                  </span>
                )}
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/admin' || item.to === '/faculty' || item.to === '/student' || item.to === '/staff'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-gutter-md px-gutter-md py-2 rounded-DEFAULT text-label-lg transition-colors duration-state-change ${
                        isActive
                          ? 'bg-light-teal text-on-light-teal dark:bg-accent-teal/20 dark:text-dark-secondary font-semibold'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`
                    }
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                ))}
              </div>
            ))}

            {/* Shared Utility Nav */}
            <div className="flex flex-col gap-1 pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
              {!collapsed && (
                <span className="px-gutter-sm text-[11px] uppercase tracking-wider font-semibold text-secondary-text dark:text-dark-on-surface-variant mb-1">
                  Account
                </span>
              )}
              {SHARED_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-gutter-md px-gutter-md py-2 rounded-DEFAULT text-label-lg transition-colors duration-state-change ${
                      isActive
                        ? 'bg-light-teal text-on-light-teal dark:bg-accent-teal/20 dark:text-dark-secondary font-semibold'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                    }`
                  }
                  title={collapsed ? item.label : undefined}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              ))}
            </div>
          </nav>
        </div>

        {/* Bottom User Card */}
        <div className="p-gutter-lg border-t border-light-outline dark:border-dark-outline">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="w-8 h-8 rounded-full bg-primary-navy text-white flex items-center justify-center text-label-sm font-semibold shrink-0">
                {user.avatarInitials}
              </div>
              {!collapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="text-label-lg font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                    {user.fullName}
                  </span>
                  <span className="text-[11px] text-accent-teal font-medium truncate">
                    {user.role === 'MAINTENANCE_STAFF' ? 'STAFF (REPAIRS)' : user.role}
                    {user.departmentCode ? ` • ${user.departmentCode}` : ''}
                  </span>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 rounded-DEFAULT text-light-on-surface-variant hover:text-occupied hover:bg-occupied-tint transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-light-surface dark:bg-dark-surface border-b border-light-outline dark:border-dark-outline px-gutter-lg lg:px-page-margin flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="lg:hidden p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-body-sm text-secondary-text dark:text-dark-on-surface-variant">
              <span className="inline-block w-2 h-2 rounded-full bg-available" />
              <span>
                Live Campus Operations •{' '}
                {new Date().toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {/* Quick Demo Role Switcher */}
            <div className="hidden md:flex items-center gap-1.5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-DEFAULT px-2 py-1">
              <span className="text-[11px] text-secondary-text dark:text-dark-on-surface-variant px-1">
                Demo Role:
              </span>
              {(['DEAN', 'HOD', 'FACULTY', 'MAINTENANCE_STAFF', 'STUDENT'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRoleQuickSwitch(r)}
                  className={`px-2 py-0.5 rounded-sm text-[11px] font-medium transition-colors ${
                    user.role === r
                      ? 'bg-primary-navy text-white dark:bg-accent-teal dark:text-on-accent-teal'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface dark:hover:bg-dark-surface'
                  }`}
                >
                  {r === 'MAINTENANCE_STAFF'
                    ? 'Staff'
                    : r === 'DEAN' || r === 'HOD'
                    ? r
                    : r.charAt(0) + r.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-accent-teal transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                className="relative p-2 rounded-DEFAULT border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-accent-teal transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-occupied text-white text-[10px] font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg shadow-lg z-50 p-gutter-md">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-light-outline dark:border-dark-outline">
                    <span className="text-title-md font-semibold">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/notifications');
                      }}
                      className="text-label-sm text-accent-teal hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {visibleNotifications.length === 0 ? (
                      <div className="py-4 text-center text-body-sm text-secondary-text">
                        No notifications for {user.departmentCode || 'your account'}.
                      </div>
                    ) : (
                      visibleNotifications.slice(0, 4).map((n) => (
                      <div
                        key={n.id}
                        className={`p-2 rounded-DEFAULT border text-body-sm ${
                          n.isRead
                            ? 'border-transparent bg-light-surface-container-low dark:bg-dark-surface-container-low'
                            : 'border-accent-teal/30 bg-light-teal/40 dark:bg-accent-teal/10'
                        }`}
                      >
                        <div className="font-medium text-light-on-surface dark:text-dark-on-surface">
                          {n.title}
                        </div>
                        <div className="text-[12px] text-secondary-text dark:text-dark-on-surface-variant mt-0.5">
                          {n.message}
                        </div>
                      </div>
                    ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-gutter-lg lg:p-page-margin max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

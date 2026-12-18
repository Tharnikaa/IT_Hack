import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { AppShell } from './layouts/AppShell';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth/AuthPages';
import { FloorMapPage } from './pages/shared/FloorMapPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { BuildingsPage, ClassroomsPage } from './pages/admin/ClassroomsPage';
import { AdminBookingsPage } from './pages/admin/AdminBookingsPage';
import { AdminMaintenancePage } from './pages/admin/AdminMaintenancePage';
import {
  AdminAnalyticsPage,
  AdminStaffPage,
  AdminUsersPage,
} from './pages/admin/AdminUsersAndAnalyticsPage';
import {
  BookClassroomPage,
  ExploreClassroomsPage,
  FacultyDashboardPage,
  MyBookingsPage,
} from './pages/faculty/FacultyPages';
import {
  MyReportedIssuesPage,
  ReportIssuePage,
  StudentDashboardPage,
} from './pages/student/StudentPages';
import { StaffDashboardPage, StaffTasksPage } from './pages/staff/StaffPages';
import {
  HelpSupportPage,
  NotificationsPage,
  ProfilePage,
  SettingsPage,
} from './pages/shared/AccountPages';
import { UserRole } from './types';

const ROLE_HOME: Record<UserRole, string> = {
  DEAN: '/admin',
  HOD: '/admin',
  FACULTY: '/faculty',
  MAINTENANCE_STAFF: '/staff',
  STUDENT: '/student',
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const RoleHomeRedirect: React.FC = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[user.role]} replace />;
};

const FloorMapRoute: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'MAINTENANCE_STAFF') {
    return <Navigate to="/staff" replace />;
  }
  return <FloorMapPage />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              <Route
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<RoleHomeRedirect />} />
                <Route path="/floor-map" element={<FloorMapRoute />} />

                {/* Admin */}
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/admin/classrooms" element={<ClassroomsPage />} />
                <Route path="/admin/buildings" element={<BuildingsPage />} />
                <Route path="/admin/bookings" element={<AdminBookingsPage />} />
                <Route path="/admin/maintenance" element={<AdminMaintenancePage />} />
                <Route path="/admin/staff" element={<AdminStaffPage />} />
                <Route path="/admin/users" element={<AdminUsersPage />} />
                <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />

                {/* Faculty */}
                <Route path="/faculty" element={<FacultyDashboardPage />} />
                <Route path="/faculty/explore" element={<ExploreClassroomsPage />} />
                <Route path="/faculty/book" element={<BookClassroomPage />} />
                <Route path="/faculty/bookings" element={<MyBookingsPage />} />

                {/* Student */}
                <Route path="/student" element={<StudentDashboardPage />} />
                <Route path="/student/report" element={<ReportIssuePage />} />
                <Route path="/student/issues" element={<MyReportedIssuesPage />} />

                {/* Maintenance Staff */}
                <Route path="/staff" element={<StaffDashboardPage />} />
                <Route path="/staff/tasks" element={<StaffTasksPage />} />
                <Route path="/staff/completed" element={<StaffTasksPage completedOnly />} />

                {/* Shared */}
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/help" element={<HelpSupportPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;

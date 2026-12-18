import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { AppShell } from './layouts/AppShell';
import { UserRole } from './types';

const LoginPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.ForgotPasswordPage })));
const FloorMapPage = lazy(() => import('./pages/shared/FloorMapPage').then((m) => ({ default: m.FloorMapPage })));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const BuildingsPage = lazy(() => import('./pages/admin/ClassroomsPage').then((m) => ({ default: m.BuildingsPage })));
const ClassroomsPage = lazy(() => import('./pages/admin/ClassroomsPage').then((m) => ({ default: m.ClassroomsPage })));
const AdminBookingsPage = lazy(() => import('./pages/admin/AdminBookingsPage').then((m) => ({ default: m.AdminBookingsPage })));
const AdminMaintenancePage = lazy(() => import('./pages/admin/AdminMaintenancePage').then((m) => ({ default: m.AdminMaintenancePage })));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminUsersAndAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })));
const AdminStaffPage = lazy(() => import('./pages/admin/AdminUsersAndAnalyticsPage').then((m) => ({ default: m.AdminStaffPage })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersAndAnalyticsPage').then((m) => ({ default: m.AdminUsersPage })));
const FacultyDashboardPage = lazy(() => import('./pages/faculty/FacultyPages').then((m) => ({ default: m.FacultyDashboardPage })));
const ExploreClassroomsPage = lazy(() => import('./pages/faculty/FacultyPages').then((m) => ({ default: m.ExploreClassroomsPage })));
const BookClassroomPage = lazy(() => import('./pages/faculty/FacultyPages').then((m) => ({ default: m.BookClassroomPage })));
const MyBookingsPage = lazy(() => import('./pages/faculty/FacultyPages').then((m) => ({ default: m.MyBookingsPage })));
const StudentDashboardPage = lazy(() => import('./pages/student/StudentPages').then((m) => ({ default: m.StudentDashboardPage })));
const ReportIssuePage = lazy(() => import('./pages/student/StudentPages').then((m) => ({ default: m.ReportIssuePage })));
const MyReportedIssuesPage = lazy(() => import('./pages/student/StudentPages').then((m) => ({ default: m.MyReportedIssuesPage })));
const StaffDashboardPage = lazy(() => import('./pages/staff/StaffPages').then((m) => ({ default: m.StaffDashboardPage })));
const StaffTasksPage = lazy(() => import('./pages/staff/StaffPages').then((m) => ({ default: m.StaffTasksPage })));
const NotificationsPage = lazy(() => import('./pages/shared/AccountPages').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('./pages/shared/AccountPages').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/shared/AccountPages').then((m) => ({ default: m.SettingsPage })));
const HelpSupportPage = lazy(() => import('./pages/shared/AccountPages').then((m) => ({ default: m.HelpSupportPage })));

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
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-body-sm text-secondary-text">
                  Loading Campus360...
                </div>
              }
            >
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
            </Suspense>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;

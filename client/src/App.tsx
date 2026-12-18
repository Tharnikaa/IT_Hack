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

const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}> = ({ children, allowedRoles }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_HOME[user.role]} replace />;
  }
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
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/classrooms"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <ClassroomsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/buildings"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <BuildingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/bookings"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminBookingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/maintenance"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminMaintenancePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/staff"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminStaffPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminUsersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/analytics"
                  element={
                    <ProtectedRoute allowedRoles={['DEAN', 'HOD']}>
                      <AdminAnalyticsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Faculty */}
                <Route
                  path="/faculty"
                  element={
                    <ProtectedRoute allowedRoles={['FACULTY', 'HOD', 'DEAN']}>
                      <FacultyDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/explore"
                  element={
                    <ProtectedRoute allowedRoles={['FACULTY', 'HOD', 'DEAN']}>
                      <ExploreClassroomsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/book"
                  element={
                    <ProtectedRoute allowedRoles={['FACULTY', 'HOD', 'DEAN']}>
                      <BookClassroomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/faculty/bookings"
                  element={
                    <ProtectedRoute allowedRoles={['FACULTY', 'HOD', 'DEAN']}>
                      <MyBookingsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Student */}
                <Route
                  path="/student"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT']}>
                      <StudentDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/report"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY', 'HOD', 'DEAN']}>
                      <ReportIssuePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/issues"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY', 'HOD', 'DEAN']}>
                      <MyReportedIssuesPage />
                    </ProtectedRoute>
                  }
                />

                {/* Maintenance Staff */}
                <Route
                  path="/staff"
                  element={
                    <ProtectedRoute allowedRoles={['MAINTENANCE_STAFF']}>
                      <StaffDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/staff/tasks"
                  element={
                    <ProtectedRoute allowedRoles={['MAINTENANCE_STAFF']}>
                      <StaffTasksPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/staff/completed"
                  element={
                    <ProtectedRoute allowedRoles={['MAINTENANCE_STAFF']}>
                      <StaffTasksPage completedOnly />
                    </ProtectedRoute>
                  }
                />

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

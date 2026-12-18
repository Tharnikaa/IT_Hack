import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Compass,
  Mail,
  Lock,
  User as UserIcon,
  Building2,
  Phone,
  ArrowRight,
  ShieldCheck,
  GraduationCap,
  Wrench,
  BookOpen,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types';

const ROLE_HOME: Record<UserRole, string> = {
  ADMIN: '/admin',
  FACULTY: '/faculty',
  MAINTENANCE_STAFF: '/staff',
  STUDENT: '/student',
};

export const LoginPage: React.FC = () => {
  const { login, loginAsRole } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@campus360.edu');
  const [password, setPassword] = useState('••••••••');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(email, password);
    if (!res.ok) {
      setError(res.error || 'Login failed');
      return;
    }
    const lower = email.toLowerCase();
    if (lower.includes('meera') || lower.includes('karthik')) navigate('/faculty');
    else if (lower.includes('rajeshwari') || lower.includes('senthil') || lower.includes('murugan'))
      navigate('/staff');
    else if (lower.includes('jeyram') || lower.includes('ananya')) navigate('/student');
    else navigate('/admin');
  };

  const quickLogin = (role: UserRole) => {
    loginAsRole(role);
    navigate(ROLE_HOME[role]);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-background dark:bg-dark-background">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-primary-navy text-white p-8 lg:p-12 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-DEFAULT bg-deep-navy flex items-center justify-center border border-white/10">
            <Compass className="w-6 h-6 text-accent-teal" />
          </div>
          <div>
            <div className="font-title text-headline-md font-semibold leading-none">Campus360</div>
            <div className="text-label-sm text-white/70 mt-1">MIT Smart Campus Operations</div>
          </div>
        </div>

        <div className="my-12 lg:my-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-teal/20 text-accent-teal text-label-sm font-medium mb-4">
            Real-Time Campus Platform
          </span>
          <h1 className="text-display-lg font-semibold tracking-tight text-white mb-4">
            Unified Classroom Availability &amp; Maintenance Operations.
          </h1>
          <p className="text-body-md text-white/75 leading-relaxed">
            Explore live floor maps, reserve smart classrooms without conflicts, and track
            AI-classified maintenance workflows from report to resolution.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 text-body-sm">
          <div>
            <div className="text-headline-md font-semibold text-white">12+</div>
            <div className="text-white/60 text-label-sm">Smart Rooms</div>
          </div>
          <div>
            <div className="text-headline-md font-semibold text-accent-teal">99.9%</div>
            <div className="text-white/60 text-label-sm">Conflict-Free</div>
          </div>
          <div>
            <div className="text-headline-md font-semibold text-white">4 Roles</div>
            <div className="text-white/60 text-label-sm">Unified Portal</div>
          </div>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-8">
          <h2 className="text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
            Sign in to Campus360
          </h2>
          <p className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant mt-1 mb-6">
            Enter your institutional email or use a one-click demo role below.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-label-lg font-medium mb-1.5">Institutional Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md focus:border-accent-teal focus:ring-accent-teal"
                  placeholder="you@campus360.edu"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-label-lg font-medium">Password</label>
                <Link to="/forgot-password" className="text-label-sm text-accent-teal hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md focus:border-accent-teal focus:ring-accent-teal"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md flex items-center justify-center gap-2 transition-colors"
            >
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* One-Click Demo Roles */}
          <div className="mt-6 pt-6 border-t border-light-outline dark:border-dark-outline">
            <div className="text-label-sm font-medium text-secondary-text dark:text-dark-on-surface-variant mb-3">
              Instant Demo Access (4 Roles)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => quickLogin('ADMIN')}
                className="flex items-center gap-2 p-2.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal bg-light-surface-container-low dark:bg-dark-surface-container text-left transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-primary-navy dark:text-dark-primary shrink-0" />
                <div>
                  <div className="text-label-lg font-medium">Admin</div>
                  <div className="text-[11px] text-secondary-text">Full Control</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => quickLogin('FACULTY')}
                className="flex items-center gap-2 p-2.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal bg-light-surface-container-low dark:bg-dark-surface-container text-left transition-colors"
              >
                <BookOpen className="w-4 h-4 text-accent-teal shrink-0" />
                <div>
                  <div className="text-label-lg font-medium">Faculty</div>
                  <div className="text-[11px] text-secondary-text">Book Rooms</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => quickLogin('MAINTENANCE_STAFF')}
                className="flex items-center gap-2 p-2.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal bg-light-surface-container-low dark:bg-dark-surface-container text-left transition-colors"
              >
                <Wrench className="w-4 h-4 text-reserved shrink-0" />
                <div>
                  <div className="text-label-lg font-medium">Staff</div>
                  <div className="text-[11px] text-secondary-text">Repairs</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => quickLogin('STUDENT')}
                className="flex items-center gap-2 p-2.5 rounded-DEFAULT border border-light-outline dark:border-dark-outline hover:border-accent-teal bg-light-surface-container-low dark:bg-dark-surface-container text-left transition-colors"
              >
                <GraduationCap className="w-4 h-4 text-available shrink-0" />
                <div>
                  <div className="text-label-lg font-medium">Student</div>
                  <div className="text-[11px] text-secondary-text">Report Issues</div>
                </div>
              </button>
            </div>
          </div>

          <p className="text-center text-body-sm text-secondary-text mt-6">
            New student?{' '}
            <Link to="/register" className="text-accent-teal font-medium hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('B.Tech Information Technology');
  const [phone, setPhone] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    register({ fullName, email, department, phone });
    navigate('/student');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-light-background dark:bg-dark-background">
      <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-8 h-8 rounded-DEFAULT bg-primary-navy flex items-center justify-center">
            <Compass className="w-5 h-5 text-accent-teal" />
          </div>
          <span className="font-title text-title-md font-semibold">Campus360</span>
        </div>
        <h1 className="text-headline-lg font-semibold">Create Student Account</h1>
        <p className="text-body-sm text-secondary-text mt-1 mb-6">
          Public registration provisions a Student portal account.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-label-lg font-medium mb-1">Full Name</label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Priya Dharshini"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Campus Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya.d@campus360.edu"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Department</label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Phone (optional)</label>
            <div className="relative">
              <Phone className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98400 00000"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md transition-colors"
          >
            Register &amp; Enter Portal
          </button>
        </form>

        <p className="text-center text-body-sm text-secondary-text mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-accent-teal font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-light-background dark:bg-dark-background">
      <div className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-8">
        <h1 className="text-headline-lg font-semibold">Reset Password</h1>
        <p className="text-body-sm text-secondary-text mt-1 mb-6">
          Enter your institutional email and we&apos;ll send a reset link.
        </p>

        {sent ? (
          <div className="p-4 rounded-DEFAULT bg-available-tint text-on-available-tint border border-available/30 flex items-start gap-3 mb-6">
            <CheckCircle2 className="w-5 h-5 text-available shrink-0 mt-0.5" />
            <div className="text-body-sm">
              Reset instructions sent to <strong>{email}</strong>. Please check your inbox.
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-label-lg font-medium mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@campus360.edu"
                className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md"
            >
              Send Reset Link
            </button>
          </form>
        )}

        <div className="text-center mt-6">
          <Link to="/login" className="text-body-sm text-accent-teal font-medium hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};

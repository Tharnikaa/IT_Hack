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
  Crown,
  Hash,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DepartmentCode, UserRole } from '../../types';
import { INITIAL_USERS, MIT_DEPARTMENTS } from '../../data/mockData';
import { DISPOSABLE_DOMAINS } from '../../utils/spamDetector';

const ROLE_HOME: Record<UserRole, string> = {
  DEAN: '/admin',
  HOD: '/admin',
  FACULTY: '/faculty',
  MAINTENANCE_STAFF: '/staff',
  STUDENT: '/student',
};

const ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  { role: 'DEAN', label: 'Dean', desc: 'Campus-wide oversight', icon: <Crown className="w-4 h-4 text-accent-teal" /> },
  { role: 'HOD', label: 'HOD', desc: 'Department head', icon: <ShieldCheck className="w-4 h-4 text-primary-navy dark:text-dark-primary" /> },
  { role: 'FACULTY', label: 'Faculty', desc: 'Lectures & bookings', icon: <BookOpen className="w-4 h-4 text-accent-teal" /> },
  { role: 'MAINTENANCE_STAFF', label: 'Staff (Repairs)', desc: 'Task resolution', icon: <Wrench className="w-4 h-4 text-reserved" /> },
  { role: 'STUDENT', label: 'Student', desc: 'Reg. No. sign-in', icon: <GraduationCap className="w-4 h-4 text-available" /> },
];

export const LoginPage: React.FC = () => {
  const { loginWithCredentials, loginStudentByRegNumber, loginAsRole } = useAuth();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState<UserRole>('DEAN');
  const [username, setUsername] = useState('dean.jayashree');
  const [password, setPassword] = useState('');
  const [regNumber, setRegNumber] = useState('2023506001');
  const [studentDept, setStudentDept] = useState<DepartmentCode>('IT');
  const [error, setError] = useState('');

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
    const sample = INITIAL_USERS.find((u) => u.role === role);
    if (role === 'STUDENT') {
      setRegNumber(sample?.regNumber || '2023506001');
      setStudentDept(sample?.departmentCode || 'IT');
    } else {
      setUsername(sample?.username || '');
      setPassword('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (selectedRole === 'STUDENT') {
      const res = await loginStudentByRegNumber(regNumber, studentDept);
      if (!res.ok) {
        setError(res.error || 'Invalid registration number.');
        return;
      }
      navigate('/student');
      return;
    }

    const res = await loginWithCredentials(selectedRole, username, password);
    if (!res.ok) {
      setError(res.error || 'Invalid username or password.');
      return;
    }
    navigate(ROLE_HOME[selectedRole]);
  };

  const demoUsersForRole = INITIAL_USERS.filter((u) => u.role === selectedRole);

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
            <div className="text-label-sm text-white/70 mt-1">
              Madras Institute of Technology, Anna University
            </div>
          </div>
        </div>

        <div className="my-12 lg:my-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-teal/20 text-accent-teal text-label-sm font-medium mb-4">
            Role-Routed Campus Operations
          </span>
          <h1 className="text-display-lg font-semibold tracking-tight text-white mb-4">
            Unified Classroom &amp; Department Maintenance Portal.
          </h1>
          <p className="text-body-md text-white/75 leading-relaxed">
            Department-scoped issue routing to Heads of Departments, campus-wide Dean oversight,
            and instant student sign-in via Registration Number.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 text-body-sm">
          <div>
            <div className="text-headline-md font-semibold text-white">9 Depts</div>
            <div className="text-white/60 text-label-sm">MIT HOD Routing</div>
          </div>
          <div>
            <div className="text-headline-md font-semibold text-accent-teal">28 Rooms</div>
            <div className="text-white/60 text-label-sm">ALHC Floor Map</div>
          </div>
          <div>
            <div className="text-headline-md font-semibold text-white">5 Roles</div>
            <div className="text-white/60 text-label-sm">Criteria Auth</div>
          </div>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-10">
        <div className="w-full max-w-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-7">
          <h2 className="text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
            Sign in to Campus360
          </h2>
          <p className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant mt-1 mb-5">
            Select your login role criteria to continue.
          </p>

          {/* Step 1: Role Criteria Selection */}
          <div className="mb-5">
            <label className="block text-label-sm font-semibold uppercase tracking-wider text-secondary-text mb-2">
              1. Select Login Role Criteria
            </label>
            <div
              role="radiogroup"
              aria-label="Select login role criteria"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {ROLE_OPTIONS.map((opt) => {
                const active = selectedRole === opt.role;
                return (
                  <button
                    key={opt.role}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectRole(opt.role)}
                    className={`p-2.5 rounded-DEFAULT border text-left transition-all ${
                      active
                        ? 'border-accent-teal bg-light-teal/50 dark:bg-accent-teal/15'
                        : 'border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container-low hover:border-accent-teal/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-medium text-body-sm">
                      {opt.icon}
                      <span>{opt.label}</span>
                    </div>
                    <div className="text-[11px] text-secondary-text mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
            >
              {error}
            </div>
          )}

          {/* Step 2: Conditional Auth Fields */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {selectedRole === 'STUDENT' ? (
              <>
                <div>
                  <label className="block text-label-lg font-medium mb-1.5">
                    Registration Number (No Password Required)
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={regNumber}
                      onChange={(e) => setRegNumber(e.target.value)}
                      placeholder="e.g., 2023506001"
                      className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-label-lg font-medium mb-1.5">Department</label>
                  <select
                    value={studentDept}
                    onChange={(e) => setStudentDept(e.target.value as DepartmentCode)}
                    className="w-full px-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
                  >
                    {MIT_DEPARTMENTS.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-label-lg font-medium mb-1.5">
                    Username or Institutional Email
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g., hod.it or dean.jayashree"
                      className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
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
                      placeholder="Enter your password"
                      aria-label="Password"
                      className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-DEFAULT bg-primary-navy hover:bg-deep-navy text-white font-medium text-body-md flex items-center justify-center gap-2 transition-colors"
            >
              <span>
                {selectedRole === 'STUDENT'
                  ? 'Sign In with Registration Number'
                  : `Sign In as ${ROLE_OPTIONS.find((r) => r.role === selectedRole)?.label}`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Demo Accounts for Selected Role */}
          <div className="mt-5 pt-4 border-t border-light-outline dark:border-dark-outline">
            <div className="text-label-sm font-medium text-secondary-text mb-2">
              Quick Demo Accounts ({ROLE_OPTIONS.find((r) => r.role === selectedRole)?.label}):
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {demoUsersForRole.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={async () => {
                    setError('');
                    const res = await loginAsRole(u.role, u.departmentCode, u.id);
                    if (!res.ok) {
                      setError(res.error || 'Demo login failed.');
                      return;
                    }
                    navigate(ROLE_HOME[u.role]);
                  }}
                  className="px-2.5 py-1 rounded-DEFAULT border border-light-outline dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] hover:border-accent-teal transition-colors"
                >
                  <span className="font-semibold">{u.fullName}</span>
                  {u.departmentCode && (
                    <span className="text-accent-teal ml-1">({u.departmentCode})</span>
                  )}
                  {u.regNumber && <span className="font-mono ml-1 text-secondary-text">#{u.regNumber}</span>}
                </button>
              ))}
            </div>
          </div>

          <p className="text-center text-body-sm text-secondary-text mt-4">
            New student?{' '}
            <Link to="/register" className="text-accent-teal font-medium hover:underline">
              Register with Reg. No.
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
  const [regNumber, setRegNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [departmentCode, setDepartmentCode] = useState<DepartmentCode>('IT');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [website, setWebsite] = useState('');
  const [formLoadedAt] = useState(() => Date.now());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (website.trim().length > 0 || Date.now() - formLoadedAt < 3000) {
      setError('Registration could not be completed. Please wait a moment and try again.');
      return;
    }
    const domain = email.toLowerCase().trim().split('@')[1] || '';
    if (DISPOSABLE_DOMAINS.has(domain)) {
      setError('Disposable email addresses are not permitted.');
      return;
    }
    const res = await register({ fullName, email, password, regNumber, departmentCode, phone });
    if (!res.ok) {
      setError(res.error || 'Registration failed.');
      return;
    }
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
        <h1 className="text-headline-lg font-semibold">Student Registration</h1>
        <p className="text-body-sm text-secondary-text mt-1 mb-6">
          Register your MIT department and Registration Number.
        </p>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-DEFAULT bg-occupied-tint text-on-occupied-tint border border-occupied/30 text-body-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />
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
            <label className="block text-label-lg font-medium mb-1">Registration Number</label>
            <div className="relative">
              <Hash className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                placeholder="e.g., 2023506045"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">MIT Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya.d@mitindia.edu"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 chars (upper, lower, number, symbol)"
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-label-lg font-medium mb-1">Department</label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-secondary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={departmentCode}
                onChange={(e) => setDepartmentCode(e.target.value as DepartmentCode)}
                className="w-full pl-9 pr-3 py-2 rounded-DEFAULT border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-body-sm"
              >
                {MIT_DEPARTMENTS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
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
          Already registered?{' '}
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
                placeholder="you@mitindia.edu"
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

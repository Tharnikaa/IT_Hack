import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, ApiError, getAuthToken, setAuthToken } from '../api/client';
import { DepartmentCode, User, UserRole } from '../types';
import { INITIAL_USERS, MIT_DEPARTMENTS } from '../data/mockData';

interface AuthContextValue {
  user: User | null;
  loginWithCredentials: (
    role: Exclude<UserRole, 'STUDENT'>,
    usernameOrEmail: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  loginStudentByRegNumber: (
    regNumber: string,
    departmentCode?: DepartmentCode
  ) => Promise<{ ok: boolean; error?: string }>;
  loginAsRole: (
    role: UserRole,
    departmentCode?: DepartmentCode,
    userId?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    regNumber?: string;
    departmentCode?: DepartmentCode;
    phone?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  updateProfile: (updates: Partial<User>) => void;
}

function getInitials(name: string): string {
  return (
    name
      .replace(/^(Dr\.|Prof\.)\s*/i, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'U'
  );
}

function mapApiUser(raw: Record<string, unknown>): User {
  const fullName = String(raw.fullName || 'User');
  const rawRole = String(raw.role || 'STUDENT');
  const role = (rawRole === 'ADMIN' ? 'DEAN' : rawRole) as UserRole;
  return {
    id: String(raw.id),
    fullName,
    username: raw.username ? String(raw.username) : undefined,
    regNumber: raw.regNumber ? String(raw.regNumber) : undefined,
    email: String(raw.email || ''),
    role,
    department: raw.department ? String(raw.department) : undefined,
    departmentCode: raw.departmentCode ? (String(raw.departmentCode) as DepartmentCode) : undefined,
    phone: raw.phone ? String(raw.phone) : undefined,
    isActive: raw.isActive !== false,
    avatarInitials: getInitials(fullName),
    createdAt: raw.createdAt ? String(raw.createdAt) : new Date().toISOString(),
  };
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('campus360_auth_user');
    if (raw) {
      try {
        return JSON.parse(raw) as User;
      } catch {
        return null;
      }
    }
    return null;
  });

  const persistUser = (u: User | null) => {
    setUser(u);
    if (u) {
      localStorage.setItem('campus360_auth_user', JSON.stringify(u));
    } else {
      localStorage.removeItem('campus360_auth_user');
    }
  };

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    api
      .me()
      .then((res) => {
        if (res.user) {
          persistUser(mapApiUser(res.user));
        }
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setAuthToken(null);
          persistUser(null);
        }
      });
  }, []);

  const loginWithCredentials: AuthContextValue['loginWithCredentials'] = async (
    role,
    usernameOrEmail,
    password
  ) => {
    const q = usernameOrEmail.trim().toLowerCase();
    if (!q || !password.trim()) {
      return { ok: false, error: 'Username and password are required.' };
    }
    try {
      const res = await api.login(q, password);
      const mapped = mapApiUser(res.user);
      if (mapped.role !== role) {
        return {
          ok: false,
          error: `This account is registered as ${mapped.role.replace('_', ' ')}, not ${role.replace('_', ' ')}.`,
        };
      }
      setAuthToken(res.token);
      persistUser(mapped);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach authentication server.';
      return { ok: false, error: msg };
    }
  };

  const loginStudentByRegNumber: AuthContextValue['loginStudentByRegNumber'] = async (
    regNumber
  ) => {
    const cleaned = regNumber.trim();
    if (!cleaned || cleaned.length < 4) {
      return { ok: false, error: 'Please enter a valid student Registration Number.' };
    }
    try {
      const res = await api.loginStudentByReg(cleaned);
      const mapped = mapApiUser(res.user);
      setAuthToken(res.token);
      persistUser(mapped);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach authentication server.';
      return { ok: false, error: msg };
    }
  };

  const loginAsRole: AuthContextValue['loginAsRole'] = async (role, departmentCode, userId) => {
    const found =
      (userId && INITIAL_USERS.find((u) => u.id === userId)) ||
      (departmentCode &&
        INITIAL_USERS.find((u) => u.role === role && u.departmentCode === departmentCode)) ||
      INITIAL_USERS.find((u) => u.role === role);
    if (!found) {
      return { ok: false, error: 'No demo account configured for this role.' };
    }

    try {
      if (found.role === 'STUDENT' && found.regNumber) {
        const res = await api.loginStudentByReg(found.regNumber);
        setAuthToken(res.token);
        persistUser(mapApiUser(res.user));
        return { ok: true };
      }
      const res = await api.demoLogin({
        email: found.email,
        role: found.role === 'DEAN' ? undefined : found.role,
        departmentCode: found.departmentCode,
      });
      setAuthToken(res.token);
      persistUser(mapApiUser(res.user));
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach authentication server.';
      return { ok: false, error: msg };
    }
  };

  const register: AuthContextValue['register'] = async (payload) => {
    if (!payload.password || payload.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters.' };
    }
    const dept = MIT_DEPARTMENTS.find((d) => d.code === (payload.departmentCode || 'IT'));
    try {
      const res = await api.register({
        fullName: payload.fullName,
        email: payload.email,
        password: payload.password,
        department: dept?.name,
        phone: payload.phone,
      });
      setAuthToken(res.token);
      persistUser(mapApiUser(res.user));
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed.';
      return { ok: false, error: msg };
    }
  };

  const logout = () => {
    setAuthToken(null);
    persistUser(null);
  };

  const updateProfile = (updates: Partial<User>) => {
    if (!user) return;
    persistUser({ ...user, ...updates });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loginWithCredentials,
        loginStudentByRegNumber,
        loginAsRole,
        register,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};

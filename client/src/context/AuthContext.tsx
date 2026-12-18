import React, { createContext, useContext, useState } from 'react';
import { DepartmentCode, User, UserRole } from '../types';
import { INITIAL_USERS, MIT_DEPARTMENTS } from '../data/mockData';

interface AuthContextValue {
  user: User | null;
  loginWithCredentials: (
    role: Exclude<UserRole, 'STUDENT'>,
    usernameOrEmail: string,
    password: string
  ) => { ok: boolean; error?: string };
  loginStudentByRegNumber: (
    regNumber: string,
    departmentCode?: DepartmentCode
  ) => { ok: boolean; error?: string };
  loginAsRole: (role: UserRole, departmentCode?: DepartmentCode, userId?: string) => void;
  register: (payload: {
    fullName: string;
    email: string;
    regNumber?: string;
    departmentCode?: DepartmentCode;
    phone?: string;
  }) => void;
  logout: () => void;
  updateProfile: (updates: Partial<User>) => void;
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

  const loginWithCredentials: AuthContextValue['loginWithCredentials'] = (
    role,
    usernameOrEmail,
    password
  ) => {
    const q = usernameOrEmail.trim().toLowerCase();
    if (!q || !password.trim()) {
      return { ok: false, error: 'Username and password are required.' };
    }
    const found = INITIAL_USERS.find(
      (u) =>
        u.role === role &&
        u.isActive &&
        (u.username?.toLowerCase() === q || u.email.toLowerCase() === q)
    );
    if (!found) {
      return {
        ok: false,
        error: `No active ${role.replace('_', ' ')} account matched "${usernameOrEmail}". Use a demo account below.`,
      };
    }
    persistUser(found);
    return { ok: true };
  };

  const loginStudentByRegNumber: AuthContextValue['loginStudentByRegNumber'] = (
    regNumber,
    departmentCode = 'IT'
  ) => {
    const cleaned = regNumber.trim();
    if (!cleaned || cleaned.length < 4) {
      return { ok: false, error: 'Please enter a valid student Registration Number.' };
    }
    const existing = INITIAL_USERS.find(
      (u) => u.role === 'STUDENT' && u.regNumber?.toLowerCase() === cleaned.toLowerCase()
    );
    if (existing) {
      persistUser(existing);
      return { ok: true };
    }
    const dept = MIT_DEPARTMENTS.find((d) => d.code === departmentCode) || MIT_DEPARTMENTS[6];
    const studentUser: User = {
      id: `u-student-${cleaned}`,
      fullName: `Student (${cleaned})`,
      regNumber: cleaned,
      email: `${cleaned}@mitindia.edu`,
      role: 'STUDENT',
      department: dept.name,
      departmentCode: dept.code,
      isActive: true,
      avatarInitials: 'ST',
      createdAt: new Date().toISOString(),
    };
    persistUser(studentUser);
    return { ok: true };
  };

  const loginAsRole = (role: UserRole, departmentCode?: DepartmentCode, userId?: string) => {
    const found =
      (userId && INITIAL_USERS.find((u) => u.id === userId)) ||
      (departmentCode &&
        INITIAL_USERS.find((u) => u.role === role && u.departmentCode === departmentCode)) ||
      INITIAL_USERS.find((u) => u.role === role);
    if (found) persistUser(found);
  };

  const register: AuthContextValue['register'] = (payload) => {
    const initials = payload.fullName
      .split(' ')
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
    const dept = MIT_DEPARTMENTS.find((d) => d.code === (payload.departmentCode || 'IT'));

    const newUser: User = {
      id: `u-${Date.now()}`,
      fullName: payload.fullName,
      regNumber: payload.regNumber || `2026${Math.floor(100000 + Math.random() * 899999)}`,
      email: payload.email,
      role: 'STUDENT',
      department: dept?.name || 'Information Technology',
      departmentCode: dept?.code || 'IT',
      phone: payload.phone,
      isActive: true,
      avatarInitials: initials || 'ST',
      createdAt: new Date().toISOString(),
    };
    persistUser(newUser);
  };

  const logout = () => persistUser(null);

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

import React, { createContext, useContext, useState } from 'react';
import { User, UserRole } from '../types';
import { INITIAL_USERS } from '../data/mockData';

interface AuthContextValue {
  user: User | null;
  login: (email: string, password?: string) => { ok: boolean; error?: string };
  loginAsRole: (role: UserRole) => void;
  register: (payload: { fullName: string; email: string; department?: string; phone?: string }) => void;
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

  const login = (email: string) => {
    const found = INITIAL_USERS.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.isActive
    );
    if (!found) {
      return { ok: false, error: 'Invalid credentials or inactive account. Try a demo role below.' };
    }
    persistUser(found);
    return { ok: true };
  };

  const loginAsRole = (role: UserRole) => {
    const found = INITIAL_USERS.find((u) => u.role === role);
    if (found) persistUser(found);
  };

  const register = (payload: { fullName: string; email: string; department?: string; phone?: string }) => {
    const initials = payload.fullName
      .split(' ')
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    const newUser: User = {
      id: `u-${Date.now()}`,
      fullName: payload.fullName,
      email: payload.email,
      role: 'STUDENT',
      department: payload.department || 'B.Tech General',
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
    <AuthContext.Provider value={{ user, login, loginAsRole, register, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};

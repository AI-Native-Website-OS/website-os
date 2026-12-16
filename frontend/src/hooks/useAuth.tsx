'use client';
import { rememberChoice } from '@/lib/homeChoice';
import { showToast } from '@/lib/toast';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { User, LoginResponse } from '@/types';
import api from '@/lib/api';
import { SessionUnavailable, registerTokenUpdater, clearLegacyProfile, setSession, logoutSession, refreshAuthToken } from '@/lib/tokenRefresh';
import { t } from '@/i18n/translate';

interface AuthContextType {
  user: User | null;
  token: string | null;
  permissions: string[];
  loading: boolean;
  restoreFailed: boolean;
  retrySession: () => void;
  login: (username: string, password: string, identity?: string | null) => Promise<void>;
  loginByCode: (phone: string, code: string, identity?: string | null) => Promise<void>;
  sendSmsCode: (phone: string) => Promise<string>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<boolean>;
  hasPermission: (code: string) => boolean;
  hasRole: (role: string) => boolean;
  isAdmin: boolean;
}

interface RegisterData {
  username: string;
  password: string;
  email?: string;
  phone?: string;
  code?: string;
  realName?: string;
  companyName?: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retrySession = () => {
    setLoading(true);
    setRestoreFailed(false);
    setAttempt(n => n + 1);
  };

  useEffect(() => {
    let active = true;
    clearLegacyProfile();
    registerTokenUpdater((session: LoginResponse | null) => {
      setRestoreFailed(false);
      setToken(session?.token ?? null);
      setUser(session?.user ?? null);
      setPermissions(session?.permissions ?? []);
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'refreshToken' && event.key !== null) return;
      setSession(null);
      if (event.newValue) retrySession();
    };
    window.addEventListener('storage', onStorage);
    refreshAuthToken(true).catch(error => {
      if (active && error instanceof SessionUnavailable) setRestoreFailed(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => {
      window.removeEventListener('storage', onStorage);
      active = false;
      registerTokenUpdater(null);
    };
  }, [attempt]);

  const login = useCallback(async (username: string, password: string, identity?: string | null) => {
    const res: any = await api.post('/auth/login', { username, password });
    if (res.code !== 200) {
      throw new Error(res.message || t('libUi.auth.loginFailed'));
    }
    rememberChoice(res.data.user?.id, identity);
    setSession(res.data);
  }, []);

  const register = useCallback(async (registerData: RegisterData) => {
    const res: any = await api.post('/auth/register', registerData);
    if (res.code !== 200) {
      throw new Error(res.message || t('libUi.auth.registerFailed'));
    }
  }, []);

  const sendSmsCode = useCallback(async (phone: string) => {
    const res: any = await api.post('/auth/send-code', { phone });
    if (res.code !== 200) {
      throw new Error(res.message || t('libUi.auth.codeFailed'));
    }
    return res.data as string;
  }, []);

  const loginByCode = useCallback(async (phone: string, code: string, identity?: string | null) => {
    const res: any = await api.post('/auth/login-by-code', { phone, code });
    if (res.code !== 200) {
      throw new Error(res.message || t('libUi.auth.loginFailed'));
    }
    rememberChoice(res.data.user?.id, identity);
    setSession(res.data);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
      return true;
    } catch {
      showToast(t('libUi.auth.logoutFailed'), 'error');
      return false;
    }
  }, []);

  const hasPermission = useCallback((code: string) => {
    return permissions.includes(code);
  }, [permissions]);

  const hasRole = useCallback((role: string) => {
    return user?.role === role;
  }, [user]);

  const isAdmin = user?.userType === 'INTERNAL';

  return (
    <AuthContext.Provider value={{ user, token, permissions, loading, restoreFailed, retrySession, login, loginByCode, sendSmsCode, register, logout, hasPermission, hasRole, isAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<AuthUser>;
  loginWithGoogleCredential: (credential: string, rememberMe?: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  setSession: (
    accessToken: string,
    refreshToken: string,
    user: AuthUser,
    csrfToken?: string
  ) => void;
  refreshUser: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const raw = localStorage.getItem('auditiq_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [loading, setLoading] = useState(true);

  const clearClientSession = () => {
    localStorage.removeItem('auditiq_access_token');
    localStorage.removeItem('auditiq_refresh_token');
    localStorage.removeItem('auditiq_csrf_token');
    localStorage.removeItem('auditiq_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const res = await api.get('/auth/me');
    setUser(res.data.user);
    localStorage.setItem('auditiq_user', JSON.stringify(res.data.user));
  };

  useEffect(() => {
    const token = localStorage.getItem('auditiq_access_token');
    if (!token) {
      setLoading(false);
      return;
    }
    refreshUser()
      .catch(() => {
        clearClientSession();
      })
      .finally(() => setLoading(false));
  }, []);

  const setSession = (
    accessToken: string,
    refreshToken: string,
    nextUser: AuthUser,
    csrfToken?: string
  ) => {
    localStorage.setItem('auditiq_access_token', accessToken);
    if (refreshToken) localStorage.setItem('auditiq_refresh_token', refreshToken);
    if (csrfToken) localStorage.setItem('auditiq_csrf_token', csrfToken);
    localStorage.setItem('auditiq_user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const login = async (email: string, password: string, rememberMe = false) => {
    const res = await api.post('/auth/login', { email, password, rememberMe });
    setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
    return res.data.user as AuthUser;
  };

  const loginWithGoogleCredential = async (credential: string, rememberMe = false) => {
    const res = await api.post('/auth/google', { credential, rememberMe });
    setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
    return res.data.user as AuthUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless of network outcome
    }
    clearClientSession();
  };

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.role === 'Super Admin') return true;
    return user.permissions?.includes(perm) || false;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        loginWithGoogleCredential,
        logout,
        setSession,
        refreshUser,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

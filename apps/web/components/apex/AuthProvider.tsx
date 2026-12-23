'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  apiFetch,
  apiMutate,
  BootstrapStatus,
  SessionContext,
  SessionTiming,
} from '@/lib/api';

interface AuthContextValue {
  loading: boolean;
  bootstrap: BootstrapStatus | null;
  session: SessionContext | null;
  authError: string | null;
  companyVersion: number;
  hasPermission: (code: string) => boolean;
  refreshAuth: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<{ ok: boolean; error?: string }>;
  extendSession: () => Promise<{ ok: boolean; error?: string; session?: SessionTiming }>;
  logout: () => Promise<void>;
  completeAuthTransition: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [session, setSession] = useState<SessionContext | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [companyVersion, setCompanyVersion] = useState(0);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const statusRes = await apiFetch<BootstrapStatus>('/api/bootstrap/status');
      if (!statusRes.data) {
        setAuthError(statusRes.error || 'Could not reach the Momken Financial Core API.');
        setBootstrap(null);
        setSession(null);
        return;
      }

      setBootstrap(statusRes.data);
      if (!statusRes.data.initialized) {
        setSession(null);
        return;
      }

      const meRes = await apiFetch<SessionContext>('/api/auth/me');
      if (meRes.data) {
        setSession(meRes.data);
      } else if (meRes.status === 401) {
        setSession(null);
      } else {
        setSession(null);
        setAuthError(meRes.error || 'Could not verify the current session.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const completeAuthTransition = useCallback(async () => {
    await refreshAuth();
    setCompanyVersion((v) => v + 1);
  }, [refreshAuth]);

  const switchCompany = useCallback(async (companyId: string) => {
    const res = await apiMutate<{
      companyId: string;
      session: SessionTiming;
    }>('/api/auth/switch-company', {
      method: 'POST',
      body: JSON.stringify({ companyId }),
    });
    if (!res.data) {
      return { ok: false, error: res.error || 'Unable to switch company.' };
    }
    const meRes = await apiFetch<SessionContext>('/api/auth/me');
    if (meRes.data) {
      setSession(meRes.data);
      setCompanyVersion((v) => v + 1);
      return { ok: true };
    }
    return { ok: false, error: meRes.error || 'Company switched, but session refresh failed.' };
  }, []);

  const extendSession = useCallback(async () => {
    const res = await apiMutate<{ extended: true; session: SessionTiming }>(
      '/api/auth/session/extend',
      { method: 'POST' },
    );
    if (!res.data?.session) {
      if (res.status === 401) {
        setSession(null);
      }
      return { ok: false, error: res.error || 'Could not extend session.' };
    }
    setSession((prev) => (prev ? { ...prev, session: res.data!.session } : prev));
    return { ok: true, session: res.data.session };
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiMutate<{ status: 'ok' }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setSession(null);
      setCompanyVersion((v) => v + 1);
    }
  }, []);

  const hasPermission = useCallback(
    (code: string) => {
      if (!session) return false;
      if (session.isAdministrator) return true;
      return session.permissions.includes(code);
    },
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      bootstrap,
      session,
      authError,
      companyVersion,
      hasPermission,
      refreshAuth,
      switchCompany,
      extendSession,
      logout,
      completeAuthTransition,
    }),
    [
      loading,
      bootstrap,
      session,
      authError,
      companyVersion,
      hasPermission,
      refreshAuth,
      switchCompany,
      extendSession,
      logout,
      completeAuthTransition,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

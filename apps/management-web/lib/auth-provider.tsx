'use client';

import type { AuthSession, MeResponse, OrganizationMembership } from '@restaurant-os/contracts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, refreshOnce, setAccessToken, setUnauthenticatedHandler } from './api';

interface AuthState {
  status: 'loading' | 'anonymous' | 'authenticated';
  user: MeResponse['user'] | null;
  activeOrganizationId: string | null;
  organizations: OrganizationMembership[];
  roles: string[];
  permissions: string[];
  branches: string[] | null;
}

interface AuthContextValue extends AuthState {
  can: (permission: string) => boolean;
  signIn: (email: string, password: string) => Promise<AuthSession>;
  register: (input: { email: string; password: string; fullName: string }) => Promise<AuthSession>;
  signOut: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  reload: () => Promise<void>;
}

const anonymous: AuthState = {
  status: 'anonymous',
  user: null,
  activeOrganizationId: null,
  organizations: [],
  roles: [],
  permissions: [],
  branches: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

function fromSession(session: AuthSession): AuthState {
  return {
    status: 'authenticated',
    user: session.user,
    activeOrganizationId: session.activeOrganizationId,
    organizations: session.organizations,
    roles: session.roles,
    permissions: session.permissions,
    branches: session.branches,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ ...anonymous, status: 'loading' });

  const loadMe = useCallback(async () => {
    const me = await api.get<MeResponse>('/auth/me');
    setState({
      status: 'authenticated',
      user: me.user,
      activeOrganizationId: me.activeOrganizationId,
      organizations: me.organizations,
      roles: me.roles,
      permissions: me.permissions,
      branches: me.branches,
    });
  }, []);

  // Restore the session on first paint: the cookie is the only thing that survives a reload.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const refreshed = await refreshOnce();
      if (cancelled) return;
      if (!refreshed) {
        setState(anonymous);
        return;
      }
      try {
        await loadMe();
      } catch {
        if (!cancelled) setState(anonymous);
      }
    })();

    setUnauthenticatedHandler(() => setState(anonymous));
    return () => {
      cancelled = true;
      setUnauthenticatedHandler(null);
    };
  }, [loadMe]);

  const adopt = useCallback((session: AuthSession) => {
    setAccessToken(session.accessToken);
    setState(fromSession(session));
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await api.post<AuthSession>('/auth/login', { email, password });
      adopt(session);
      return session;
    },
    [adopt],
  );

  const register = useCallback(
    async (input: { email: string; password: string; fullName: string }) => {
      const session = await api.post<AuthSession>('/auth/register', input);
      adopt(session);
      return session;
    },
    [adopt],
  );

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } finally {
      setAccessToken(null);
      setState(anonymous);
    }
  }, []);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const session = await api.post<AuthSession>('/auth/switch-organization', { organizationId });
      adopt(session);
    },
    [adopt],
  );

  const reload = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      can: (permission: string) => state.permissions.includes(permission),
      signIn,
      register,
      signOut,
      switchOrganization,
      reload,
    }),
    [state, signIn, register, signOut, switchOrganization, reload],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}

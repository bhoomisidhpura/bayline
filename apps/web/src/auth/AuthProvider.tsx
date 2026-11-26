import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch, getToken, setToken } from '../api';
import { AuthContext } from './context';
import type { AuthUser } from './context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(() => getToken() !== null);

  // On page load, check whether a saved token is still valid.
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    apiFetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => !cancelled && setUser(u))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  // apiFetch announces when the server rejects our token.
  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('bayline:unauthorized', onUnauthorized);
    return () => window.removeEventListener('bayline:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return body.errors ? 'Enter a valid email and password' : (body.message ?? 'Sign in failed');
      }
      setToken(body.accessToken);
      setUser(body.user);
      return null;
    } catch {
      return 'Could not reach the API. Is it running?';
    }
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: string) =>
      !!user && (user.permissions.includes('*') || user.permissions.includes(permission)),
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, login, logout, can }),
    [user, loading, login, logout, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
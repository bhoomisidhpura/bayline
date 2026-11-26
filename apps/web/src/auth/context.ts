import { createContext, useContext } from 'react';

export type AuthUser = {
  id: string;
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
};

export type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  /** Resolves to null on success, or an error message to show. */
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => void;
  can: (permission: string) => boolean;
};

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
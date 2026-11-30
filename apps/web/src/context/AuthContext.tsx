/**
 * React Authentication Context and Provider.
 * Manages user authentication state, session bootstrapping via refresh cookies,
 * and handles login, registration, and logout workflows.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { User } from '../api/types';
import * as authApi from '../api/auth';
import { refreshAccessToken, setAccessToken, setOnUnauthorized } from '../api/client';

export interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (displayName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await authApi.getCurrentUser();
      setUser(currentUser);
    } catch {
      setUser(null);
      setAccessToken(null);
    }
  }, []);

  // Bootstrap session on initial app render using HTTP-only refresh token cookie
  useEffect(() => {
    let mounted = true;

    setOnUnauthorized(() => {
      if (mounted) {
        setUser(null);
      }
    });

    const initAuth = async () => {
      setIsLoading(true);
      try {
        const token = await refreshAccessToken();
        if (token && mounted) {
          await refreshUser();
        }
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    initAuth();

    return () => {
      mounted = false;
    };
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      setIsLoading(true);
      setError(null);
      try {
        await authApi.login(email, password);
        const currentUser = await authApi.getCurrentUser();
        setUser(currentUser);
      } catch (err: any) {
        const message = err.message || 'Login failed. Please check your credentials.';
        setError(message);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const signup = useCallback(
    async (displayName: string, email: string, password: string) => {
      setIsLoading(true);
      setError(null);
      try {
        await authApi.signup(displayName, email, password);
      } catch (err: any) {
        const message = err.message || 'Registration failed. Please try again.';
        setError(message);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      await authApi.logout();
    } catch {
      // Continue cleanup even if server revocation call fails
    } finally {
      setUser(null);
      setAccessToken(null);
      setIsLoading(false);
    }
  }, []);

  const value: AuthContextType = {
    user,
    isAuthenticated: Boolean(user),
    isLoading,
    error,
    login,
    signup,
    logout,
    refreshUser,
    clearError,
    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/**
 * Authentication and User Session API calls.
 */

import { apiClient, setAccessToken } from './client';
import {
  User,
  AuthTokenResponse,
  SignupResponse,
  GoogleLoginResponse,
  MessageResponse,
} from './types';

export async function signup(displayName: string, email: string, password: string): Promise<SignupResponse> {
  return apiClient<SignupResponse>('/api/auth/signup', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({
      display_name: displayName,
      email,
      password,
    }),
  });
}

export async function login(email: string, password: string): Promise<AuthTokenResponse> {
  const result = await apiClient<AuthTokenResponse>('/api/auth/login', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(result.access_token);
  return result;
}

export async function getGoogleLoginUrl(): Promise<GoogleLoginResponse> {
  return apiClient<GoogleLoginResponse>('/api/auth/google/login', {
    method: 'GET',
    skipAuth: true,
  });
}

export async function handleGoogleCallback(code: string, state: string): Promise<AuthTokenResponse> {
  const params = new URLSearchParams({ code, state });
  const result = await apiClient<AuthTokenResponse>(`/api/auth/google/callback?${params.toString()}`, {
    method: 'GET',
    skipAuth: true,
  });
  setAccessToken(result.access_token);
  return result;
}

export async function verifyEmail(token: string): Promise<MessageResponse> {
  return apiClient<MessageResponse>('/api/auth/verify-email', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ token }),
  });
}

export async function resendVerificationEmail(email: string): Promise<MessageResponse> {
  return apiClient<MessageResponse>('/api/auth/resend-verification', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ email }),
  });
}

export async function forgotPassword(email: string): Promise<MessageResponse> {
  return apiClient<MessageResponse>('/api/auth/forgot-password', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(token: string, newPassword: string): Promise<MessageResponse> {
  return apiClient<MessageResponse>('/api/auth/reset-password', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({
      token,
      new_password: newPassword,
    }),
  });
}

export async function logout(): Promise<MessageResponse> {
  try {
    const result = await apiClient<MessageResponse>('/api/auth/logout', {
      method: 'POST',
      skipRefreshRetry: true,
    });
    setAccessToken(null);
    return result;
  } catch (err) {
    setAccessToken(null);
    throw err;
  }
}

export async function getCurrentUser(): Promise<User> {
  return apiClient<User>('/api/auth/me', {
    method: 'GET',
  });
}

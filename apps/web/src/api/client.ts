/**
 * Core HTTP API client with automatic token attachment, 401 silent token refresh,
 * and structured error resolution.
 */

import { ApiError, AuthTokenResponse } from './types';

let currentAccessToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function getAccessToken(): string | null {
  return currentAccessToken;
}

export function setOnUnauthorized(callback: () => void): void {
  onUnauthorizedCallback = callback;
}

/**
 * Attempts to silently refresh the access token via the HTTP-only rotating refresh cookie.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // Sends HTTP-only refresh cookie
      });

      if (!response.ok) {
        setAccessToken(null);
        if (onUnauthorizedCallback) onUnauthorizedCallback();
        return null;
      }

      const data: AuthTokenResponse = await response.json();
      setAccessToken(data.access_token);
      return data.access_token;
    } catch {
      setAccessToken(null);
      if (onUnauthorizedCallback) onUnauthorizedCallback();
      return null;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefreshRetry?: boolean;
}

/**
 * Main typed request method.
 */
export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuth = false, skipRefreshRetry = false, headers = {}, ...rest } = options;

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  if (!skipAuth && currentAccessToken) {
    requestHeaders['Authorization'] = `Bearer ${currentAccessToken}`;
  }

  const url = endpoint.startsWith('http') ? endpoint : endpoint;

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: requestHeaders,
      credentials: 'include', // Ensure cookies are sent and received
    });
  } catch (networkError) {
    throw new ApiError(0, `Network error: ${String(networkError)}`);
  }

  // Handle 401 Unauthorized by attempting silent refresh once
  if (response.status === 401 && !skipAuth && !skipRefreshRetry && endpoint !== '/api/auth/refresh' && endpoint !== '/api/auth/login') {
    const newToken = await refreshAccessToken();
    if (newToken) {
      // Retry request with newly refreshed access token
      requestHeaders['Authorization'] = `Bearer ${newToken}`;
      return apiClient<T>(endpoint, {
        ...options,
        skipRefreshRetry: true,
        headers: requestHeaders,
      });
    }
  }

  // Parse response
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  let body: any = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      body = await response.json();
    } catch {
      body = null;
    }
  } else {
    body = await response.text();
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code: string | undefined;
    let details: unknown;

    if (body && typeof body === 'object') {
      if (body.error && typeof body.error === 'object') {
        message = body.error.message || message;
        code = body.error.code;
        details = body.error.details;
      } else if (typeof body.detail === 'string') {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        // Pydantic validation error array
        message = body.detail.map((d: any) => d.msg || JSON.stringify(d)).join('; ');
        details = body.detail;
      } else if (body.message) {
        message = body.message;
      }
    }

    throw new ApiError(response.status, message, code, details);
  }

  return body as T;
}

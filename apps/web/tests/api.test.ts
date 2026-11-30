/**
 * Unit tests for API Client and Error Handling (Phase 9).
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  apiClient,
  setAccessToken,
  getAccessToken,
  refreshAccessToken,
  setOnUnauthorized,
} from '../src/api/client';
import { ApiError } from '../src/api/types';

describe('Frontend API Client (Phase 9)', () => {
  beforeEach(() => {
    setAccessToken(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('manages access token in memory without localStorage exposure', () => {
    expect(getAccessToken()).toBeNull();
    setAccessToken('test-access-token-123');
    expect(getAccessToken()).toBe('test-access-token-123');
    setAccessToken(null);
    expect(getAccessToken()).toBeNull();
  });

  it('attaches Authorization header when access token is present', async () => {
    setAccessToken('valid-jwt-token');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ status: 'ok' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const result = await apiClient<{ status: string }>('/api/test-endpoint');

    expect(result).toEqual({ status: 'ok' });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toBe('/api/test-endpoint');
    expect(callArgs[1].headers['Authorization']).toBe('Bearer valid-jwt-token');
    expect(callArgs[1].credentials).toBe('include');
  });

  it('skips Authorization header when skipAuth is true', async () => {
    setAccessToken('valid-jwt-token');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ message: 'public' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await apiClient('/api/auth/signup', { skipAuth: true });

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[1].headers['Authorization']).toBeUndefined();
  });

  it('handles 204 No Content cleanly without parsing error', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      headers: new Headers(),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await apiClient<void>('/api/boards/123', { method: 'DELETE' });
    expect(res).toBeUndefined();
  });

  it('parses structured API error responses and throws ApiError', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email address already exists.',
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    try {
      await apiClient('/api/auth/signup', { method: 'POST', body: '{}' });
      expect.unreachable('Should have thrown ApiError');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.code).toBe('EMAIL_ALREADY_EXISTS');
      expect(err.message).toBe('An account with this email address already exists.');
    }
  });

  it('parses FastAPI/Pydantic validation errors appropriately', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        detail: [
          { loc: ['body', 'password'], msg: 'String should have at least 8 characters' },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    try {
      await apiClient('/api/auth/signup', { method: 'POST', body: '{}' });
      expect.unreachable('Should have thrown ApiError');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(422);
      expect(err.message).toContain('String should have at least 8 characters');
    }
  });

  it('automatically performs silent token refresh on 401 and retries original request', async () => {
    setAccessToken('expired-access-token');

    let requestCount = 0;
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      requestCount++;

      // 1. First call to protected endpoint fails with 401
      if (url === '/api/boards' && requestCount === 1) {
        return {
          ok: false,
          status: 401,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ detail: 'Token expired' }),
        };
      }

      // 2. Refresh endpoint succeeds and returns new token
      if (url === '/api/auth/refresh') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            access_token: 'brand-new-refreshed-token',
            token_type: 'bearer',
            expires_in: 900,
          }),
        };
      }

      // 3. Retried call to protected endpoint succeeds with new token
      if (url === '/api/boards' && requestCount === 3) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ items: [{ id: 'b1', title: 'Refreshed Board' }] }),
        };
      }

      throw new Error(`Unexpected fetch to ${url}`);
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await apiClient<{ items: any[] }>('/api/boards');

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('Refreshed Board');
    expect(getAccessToken()).toBe('brand-new-refreshed-token');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('triggers onUnauthorized callback if silent refresh fails', async () => {
    setAccessToken('stale-token');
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);

    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/auth/refresh') {
        return {
          ok: false,
          status: 401,
          headers: new Headers(),
          text: async () => 'Session expired',
        };
      }
      return {
        ok: false,
        status: 401,
        headers: new Headers(),
        json: async () => ({ detail: 'Unauthorized' }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    const refreshed = await refreshAccessToken();
    expect(refreshed).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalled();
  });
});

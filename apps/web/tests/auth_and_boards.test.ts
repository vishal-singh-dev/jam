/**
 * Unit tests for Authentication & Board Services and Validation Logic (Phase 9).
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import * as authApi from '../src/api/auth';
import * as boardsApi from '../src/api/boards';
import { setAccessToken, getAccessToken } from '../src/api/client';

describe('Frontend Auth and Board APIs (Phase 9)', () => {
  beforeEach(() => {
    setAccessToken(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('authApi workflows', () => {
    it('signup calls /api/auth/signup with correct JSON payload', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          message: 'User created successfully',
          user_id: 'user-123',
          email: 'alice@example.com',
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.signup('Alice Dev', 'alice@example.com', 'securepass123');

      expect(res.user_id).toBe('user-123');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/signup',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            display_name: 'Alice Dev',
            email: 'alice@example.com',
            password: 'securepass123',
          }),
        })
      );
    });

    it('login calls /api/auth/login and stores access token', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          access_token: 'login-token-xyz',
          token_type: 'bearer',
          expires_in: 900,
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.login('alice@example.com', 'securepass123');

      expect(res.access_token).toBe('login-token-xyz');
      expect(getAccessToken()).toBe('login-token-xyz');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/login',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'alice@example.com',
            password: 'securepass123',
          }),
        })
      );
    });

    it('getCurrentUser fetches /api/auth/me using current access token', async () => {
      setAccessToken('active-jwt');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          id: 'user-abc',
          display_name: 'Bob',
          email: 'bob@example.com',
          email_verified: true,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const user = await authApi.getCurrentUser();

      expect(user.id).toBe('user-abc');
      expect(user.display_name).toBe('Bob');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/me',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer active-jwt',
          }),
        })
      );
    });

    it('handleGoogleCallback exchanges code and state for access token', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          access_token: 'google-oauth-token',
          token_type: 'bearer',
          expires_in: 900,
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.handleGoogleCallback('test-auth-code', 'test-state-nonce');

      expect(res.access_token).toBe('google-oauth-token');
      expect(getAccessToken()).toBe('google-oauth-token');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/google/callback?code=test-auth-code&state=test-state-nonce',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('verifyEmail calls /api/auth/verify-email', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Email verified' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.verifyEmail('token-12345');
      expect(res.message).toBe('Email verified');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/verify-email',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ token: 'token-12345' }),
        })
      );
    });

    it('forgotPassword calls /api/auth/forgot-password', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Reset email sent' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.forgotPassword('user@example.com');
      expect(res.message).toBe('Reset email sent');
    });

    it('resetPassword calls /api/auth/reset-password', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Password reset' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await authApi.resetPassword('reset-tok', 'new-pass-123');
      expect(res.message).toBe('Password reset');
    });

    it('logout calls /api/auth/logout and clears in-memory token', async () => {
      setAccessToken('token-to-clear');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'Logged out' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      await authApi.logout();

      expect(getAccessToken()).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/logout',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  describe('boardsApi workflows', () => {
    it('getBoards queries /api/boards with pagination parameters', async () => {
      setAccessToken('tok');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          items: [
            { id: 'b1', title: 'Board 1', owner_id: 'u1', created_at: '', updated_at: '' },
          ],
          total: 1,
          page: 1,
          limit: 20,
          pages: 1,
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await boardsApi.getBoards(1, 20);

      expect(res.items).toHaveLength(1);
      expect(res.items[0].title).toBe('Board 1');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/boards?page=1&limit=20',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('createBoard sends POST /api/boards with title', async () => {
      setAccessToken('tok');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          id: 'new-board-id',
          title: 'Architecture Diagram',
          owner_id: 'u1',
          created_at: '',
          updated_at: '',
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const board = await boardsApi.createBoard('Architecture Diagram');

      expect(board.id).toBe('new-board-id');
      expect(board.title).toBe('Architecture Diagram');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/boards',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ title: 'Architecture Diagram' }),
        })
      );
    });

    it('deleteBoard sends DELETE /api/boards/{id}', async () => {
      setAccessToken('tok');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 204,
        headers: new Headers(),
      });
      vi.stubGlobal('fetch', mockFetch);

      await boardsApi.deleteBoard('target-board-id');

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/boards/target-board-id',
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('getBoardMembers unwraps BoardMemberListResponse items array', async () => {
      setAccessToken('tok');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          items: [
            {
              id: 'm1',
              board_id: 'b123',
              user_id: 'u1',
              role: 'owner',
              display_name: 'Owner User',
              created_at: '',
            },
          ],
          total: 1,
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const members = await boardsApi.getBoardMembers('b123');

      expect(Array.isArray(members)).toBe(true);
      expect(members).toHaveLength(1);
      expect(members[0].role).toBe('owner');
    });

    it('getCollaborationToken sends POST /api/boards/{id}/collaboration-token', async () => {
      setAccessToken('tok');
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          token: 'collab-token-jwt',
          token_type: 'Bearer',
          expires_in: 3600,
          board_id: 'b123',
          role: 'editor',
        }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await boardsApi.getCollaborationToken('b123');

      expect(res.token).toBe('collab-token-jwt');
      expect(res.role).toBe('editor');
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/boards/b123/collaboration-token',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });
});

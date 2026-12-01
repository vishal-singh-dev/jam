/**
 * Hocuspocus WebSocket Collaboration Provider & Token Renewal Manager (Phase 13).
 *
 * Binds a board's Y.Doc to the authenticated Hocuspocus server (`board:{boardId}`)
 * using short-lived JWT collaboration tokens issued by FastAPI.
 * Handles connection lifecycle, sync state, viewer read-only roles, and automatic
 * token renewal on expiration or reconnection.
 */

import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { getCollaborationToken } from '../api/boards';
import { BoardRole, CollaborationTokenResponse } from '../api/types';

export type CollaborationConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'synced'
  | 'disconnected'
  | 'error';

export interface CreateCollaborationProviderOptions {
  boardId: string;
  doc: Y.Doc;
  wsUrl?: string;
  initialToken?: CollaborationTokenResponse | null;
  autoConnect?: boolean;
  /** Optional custom token fetcher (defaults to FastAPI getCollaborationToken). */
  fetchToken?: (boardId: string) => Promise<CollaborationTokenResponse>;
  /** Optional WebSocketPolyfill for Node/Vitest environments. */
  WebSocketPolyfill?: unknown;
  onStatusChange?: (status: CollaborationConnectionStatus) => void;
  onSynced?: (isSynced: boolean) => void;
  onRoleChange?: (role: BoardRole) => void;
  onError?: (message: string | null) => void;
}

export interface BoardCollaborationClient {
  provider: HocuspocusProvider;
  getToken: () => Promise<string>;
  invalidateToken: () => void;
  reconnect: () => void;
  destroy: () => void;
}

const TOKEN_REFRESH_BUFFER_MS = 60_000;
const VALID_BOARD_ID_RE = /^[a-zA-Z0-9_-]+$/;

/**
 * Formats the canonical Hocuspocus document name (`board:{boardId}`).
 */
export function getBoardDocumentName(boardId: string): string {
  const trimmed = boardId.trim();
  if (!trimmed || !VALID_BOARD_ID_RE.test(trimmed)) {
    throw new Error(`Invalid board ID for collaboration document: '${boardId}'`);
  }
  return `board:${trimmed}`;
}

/**
 * Resolves the WebSocket URL for the Hocuspocus collaboration service.
 * Uses VITE_COLLABORATION_WS_URL if configured, otherwise derives ws:// or wss://
 * from the current browser location on port 1234.
 */
export function getCollaborationWsUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_COLLABORATION_WS_URL;

  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim();
  }

  if (typeof window !== 'undefined' && window.location) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const hostname = window.location.hostname || 'localhost';
    return `${protocol}//${hostname}:1234`;
  }

  return 'ws://localhost:1234';
}

/**
 * Creates and configures a HocuspocusProvider with automatic token renewal.
 */
export function createBoardCollaborationProvider(
  options: CreateCollaborationProviderOptions
): BoardCollaborationClient {
  const {
    boardId,
    doc,
    wsUrl = getCollaborationWsUrl(),
    initialToken = null,
    autoConnect = true,
    fetchToken = getCollaborationToken,
    onStatusChange,
    onSynced,
    onRoleChange,
    onError,
  } = options;

  const documentName = getBoardDocumentName(boardId);

  let cachedToken: string | null = initialToken?.token ?? null;
  let expiresAtMs: number = initialToken
    ? Date.now() + initialToken.expires_in * 1000
    : 0;
  let inFlightTokenPromise: Promise<string> | null = null;
  let hasAuthError = false;
  let isDestroyed = false;

  if (initialToken?.role) {
    onRoleChange?.(initialToken.role);
  }

  const invalidateToken = (): void => {
    cachedToken = null;
    expiresAtMs = 0;
  };

  const getToken = async (): Promise<string> => {
    const now = Date.now();
    if (cachedToken && now < expiresAtMs - TOKEN_REFRESH_BUFFER_MS) {
      return cachedToken;
    }

    if (inFlightTokenPromise) {
      return inFlightTokenPromise;
    }

    inFlightTokenPromise = (async () => {
      try {
        const res = await fetchToken(boardId);
        if (!isDestroyed) {
          cachedToken = res.token;
          expiresAtMs = Date.now() + res.expires_in * 1000;
          onRoleChange?.(res.role);
          onError?.(null);
        }
        return res.token;
      } catch (err) {
        invalidateToken();
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to obtain collaboration token';
        if (!isDestroyed) {
          onError?.(message);
          onStatusChange?.('error');
        }
        throw err;
      } finally {
        inFlightTokenPromise = null;
      }
    })();

    return inFlightTokenPromise;
  };

  const providerConfig: Record<string, unknown> = {
    url: wsUrl,
    name: documentName,
    document: doc,
    token: getToken,
    connect: autoConnect,
    quiet: true,
    onStatus: ({ status }: { status: string }) => {
      if (isDestroyed) return;
      if (status === 'connecting') {
        onStatusChange?.('connecting');
      } else if (status === 'connected') {
        onStatusChange?.(provider.isSynced ? 'synced' : 'connected');
      } else if (status === 'disconnected') {
        onSynced?.(false);
        if (!hasAuthError) {
          onStatusChange?.('disconnected');
        }
      }
    },
    onSynced: ({ state }: { state: boolean }) => {
      if (isDestroyed) return;
      onSynced?.(state);
      if (state) {
        hasAuthError = false;
        onError?.(null);
        onStatusChange?.('synced');
      }
    },
    onAuthenticated: () => {
      if (isDestroyed) return;
      hasAuthError = false;
      onError?.(null);
    },
    onAuthenticationFailed: ({ reason }: { reason: string }) => {
      if (isDestroyed) return;
      hasAuthError = true;
      invalidateToken();
      onSynced?.(false);
      onError?.(reason || 'WebSocket authentication failed');
      onStatusChange?.('error');
    },
    onDisconnect: () => {
      if (isDestroyed) return;
      onSynced?.(false);
      if (!hasAuthError) {
        onStatusChange?.('disconnected');
      }
    },
  };

  if (options.WebSocketPolyfill) {
    providerConfig.WebSocketPolyfill = options.WebSocketPolyfill;
  }

  let provider = new HocuspocusProvider(
    providerConfig as unknown as ConstructorParameters<typeof HocuspocusProvider>[0]
  );

  const reconnect = (): void => {
    if (isDestroyed) return;
    hasAuthError = false;
    invalidateToken();
    onError?.(null);
    onStatusChange?.('connecting');
    provider.destroy();
    provider = new HocuspocusProvider(
      {
        ...providerConfig,
        connect: true,
      } as unknown as ConstructorParameters<typeof HocuspocusProvider>[0]
    );
  };

  const destroy = (): void => {
    isDestroyed = true;
    invalidateToken();
    provider.destroy();
  };

  return {
    get provider() {
      return provider;
    },
    getToken,
    invalidateToken,
    reconnect,
    destroy,
  };
}

/**
 * React hook for binding a board's Y.Doc to Hocuspocus live sync (Phase 13).
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { BoardRole, CollaborationTokenResponse } from '../api/types';
import {
  BoardCollaborationClient,
  CollaborationConnectionStatus,
  createBoardCollaborationProvider,
} from './collaborationProvider';

export interface UseCollaborationOptions {
  boardId: string;
  doc: Y.Doc;
  initialToken?: CollaborationTokenResponse | null;
  wsUrl?: string;
  enabled?: boolean;
}

export interface UseCollaborationReturn {
  status: CollaborationConnectionStatus;
  isConnected: boolean;
  isSynced: boolean;
  isReadOnly: boolean;
  role: BoardRole | null;
  error: string | null;
  provider: HocuspocusProvider | null;
  reconnect: () => void;
}

export function useCollaboration({
  boardId,
  doc,
  initialToken = null,
  wsUrl,
  enabled = true,
}: UseCollaborationOptions): UseCollaborationReturn {
  const [status, setStatus] = useState<CollaborationConnectionStatus>(
    enabled ? 'connecting' : 'disconnected'
  );
  const [isSynced, setIsSynced] = useState<boolean>(false);
  const [role, setRole] = useState<BoardRole | null>(
    initialToken?.role ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [providerInstance, setProviderInstance] =
    useState<HocuspocusProvider | null>(null);

  const clientRef = useRef<BoardCollaborationClient | null>(null);

  useEffect(() => {
    if (!enabled || !boardId) {
      setStatus('disconnected');
      setIsSynced(false);
      setProviderInstance(null);
      return;
    }

    setStatus('connecting');
    setError(null);

    const client = createBoardCollaborationProvider({
      boardId,
      doc,
      wsUrl,
      initialToken,
      onStatusChange: (nextStatus) => setStatus(nextStatus),
      onSynced: (synced) => setIsSynced(synced),
      onRoleChange: (nextRole) => setRole(nextRole),
      onError: (errMsg) => setError(errMsg),
    });

    clientRef.current = client;
    setProviderInstance(client.provider);

    return () => {
      client.destroy();
      clientRef.current = null;
      setProviderInstance(null);
    };
  }, [boardId, doc, wsUrl, enabled, initialToken]);

  const reconnect = useCallback(() => {
    if (clientRef.current) {
      clientRef.current.reconnect();
      setProviderInstance(clientRef.current.provider);
    }
  }, []);

  const isConnected = status === 'connected' || status === 'synced';
  const isReadOnly = role === 'viewer';

  return {
    status,
    isConnected,
    isSynced,
    isReadOnly,
    role,
    error,
    provider: providerInstance,
    reconnect,
  };
}

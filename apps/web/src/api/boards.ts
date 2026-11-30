/**
 * Board CRUD and Collaboration Token API calls.
 */

import { apiClient } from './client';
import {
  Board,
  BoardListResponse,
  BoardMember,
  CollaborationTokenResponse,
} from './types';

export async function getBoards(page = 1, limit = 20): Promise<BoardListResponse> {
  return apiClient<BoardListResponse>(`/api/boards?page=${page}&limit=${limit}`, {
    method: 'GET',
  });
}

export async function getBoard(boardId: string): Promise<Board> {
  return apiClient<Board>(`/api/boards/${boardId}`, {
    method: 'GET',
  });
}

export async function createBoard(title: string): Promise<Board> {
  return apiClient<Board>('/api/boards', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
}

export async function updateBoard(boardId: string, title: string): Promise<Board> {
  return apiClient<Board>(`/api/boards/${boardId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function deleteBoard(boardId: string): Promise<void> {
  return apiClient<void>(`/api/boards/${boardId}`, {
    method: 'DELETE',
  });
}

export async function getBoardMembers(boardId: string): Promise<BoardMember[]> {
  return apiClient<BoardMember[]>(`/api/boards/${boardId}/members`, {
    method: 'GET',
  });
}

export async function getCollaborationToken(boardId: string): Promise<CollaborationTokenResponse> {
  return apiClient<CollaborationTokenResponse>(`/api/boards/${boardId}/collaboration-token`, {
    method: 'POST',
  });
}

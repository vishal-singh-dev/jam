/**
 * Shared API contracts and data models for Whiteboard Web Application.
 */

export interface User {
  id: string;
  display_name: string;
  email: string;
  email_verified: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Board {
  id: string;
  owner_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type BoardRole = 'owner' | 'editor' | 'viewer';

export interface BoardMember {
  id: string;
  board_id: string;
  user_id: string;
  role: BoardRole;
  created_at: string;
  updated_at: string;
  display_name?: string;
  email?: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface SignupResponse {
  message: string;
  user_id: string;
  email: string;
}

export interface GoogleLoginResponse {
  authorization_url: string;
  state: string;
}

export interface BoardListResponse {
  items: Board[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface BoardMemberListResponse {
  items: BoardMember[];
  total: number;
}

export interface CollaborationTokenResponse {
  token: string;
  token_type: string;
  expires_in: number;
  board_id: string;
  role: BoardRole;
}

export interface MessageResponse {
  message: string;
}

export interface ApiErrorDetail {
  loc?: (string | number)[];
  msg: string;
  type?: string;
}

export class ApiError extends Error {
  public status: number;
  public code?: string;
  public details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

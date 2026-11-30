/**
 * JWT Collaboration Token verification and authentication for WebSocket clients (Phase 7).
 */

import jwt, { JwtPayload } from 'jsonwebtoken';

export type BoardRole = 'owner' | 'editor' | 'viewer';

export interface CollaborationTokenPayload extends JwtPayload {
  sub: string;
  board_id: string;
  role: BoardRole;
  name?: string;
  email?: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface VerifyTokenOptions {
  issuer?: string;
  audience?: string;
}

const VALID_ROLES: ReadonlySet<string> = new Set(['owner', 'editor', 'viewer']);

/**
 * Verify and validate a collaboration JWT token.
 *
 * Enforces cryptographic signature verification, issuer, audience, expiration,
 * and required claim presence (sub, board_id, role).
 */
export function verifyCollaborationToken(
  token: string,
  secret: string,
  options: VerifyTokenOptions = {}
): CollaborationTokenPayload {
  if (!token || typeof token !== 'string' || !token.trim()) {
    throw new Error('Unauthorized: missing or empty collaboration token');
  }

  const expectedIssuer = options.issuer ?? 'whiteboard-api';
  const expectedAudience = options.audience ?? 'whiteboard-collaboration';

  const decoded = jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: expectedIssuer,
    audience: expectedAudience,
  });

  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('Unauthorized: invalid token payload format');
  }

  const payload = decoded as Partial<CollaborationTokenPayload>;

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error("Unauthorized: token missing required 'sub' (user ID) claim");
  }

  if (!payload.board_id || typeof payload.board_id !== 'string') {
    throw new Error("Unauthorized: token missing required 'board_id' claim");
  }

  if (!payload.role || !VALID_ROLES.has(payload.role)) {
    throw new Error(
      `Unauthorized: token has invalid or missing 'role' claim: '${payload.role}'. Must be one of: owner, editor, viewer`
    );
  }

  return payload as CollaborationTokenPayload;
}

/**
 * Helper to generate a valid collaboration token for testing.
 */
export function createTestCollaborationToken(
  payload: {
    userId: string;
    boardId: string;
    role: BoardRole;
    name?: string;
    email?: string;
    expiresInSeconds?: number;
    issuer?: string;
    audience?: string;
  },
  secret: string
): string {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (payload.expiresInSeconds ?? 3600);

  const claims: Record<string, unknown> = {
    sub: payload.userId,
    board_id: payload.boardId,
    role: payload.role,
    name: payload.name ?? 'Test Collaborator',
    email: payload.email ?? 'collab@example.com',
    iss: payload.issuer ?? 'whiteboard-api',
    aud: payload.audience ?? 'whiteboard-collaboration',
    iat: now,
    exp,
  };

  return jwt.sign(claims, secret, { algorithm: 'HS256' });
}

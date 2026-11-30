/**
 * Unit tests for custom history-based router (Phase 9).
 */

import { describe, it, expect } from 'vitest';

// Testable router path matching logic
function matchPath(pattern: string, pathname: string): { matched: boolean; params: Record<string, string> } {
  if (pattern === pathname) {
    return { matched: true, params: {} };
  }

  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);

  if (patternParts.length !== pathParts.length) {
    return { matched: false, params: {} };
  }

  const params: Record<string, string> = {};

  for (let i = 0; i < patternParts.length; i++) {
    const pPart = patternParts[i];
    const actualPart = pathParts[i];

    if (pPart.startsWith(':')) {
      const paramName = pPart.slice(1);
      params[paramName] = actualPart;
    } else if (pPart !== actualPart) {
      return { matched: false, params: {} };
    }
  }

  return { matched: true, params };
}

describe('Frontend Router: matchPath (Phase 9)', () => {
  it('matches exact root and static routes', () => {
    expect(matchPath('/', '/')).toEqual({ matched: true, params: {} });
    expect(matchPath('/login', '/login')).toEqual({ matched: true, params: {} });
    expect(matchPath('/signup', '/signup')).toEqual({ matched: true, params: {} });
    expect(matchPath('/dashboard', '/dashboard')).toEqual({ matched: true, params: {} });
  });

  it('rejects unmatched routes and length mismatches', () => {
    expect(matchPath('/login', '/dashboard')).toEqual({ matched: false, params: {} });
    expect(matchPath('/dashboard', '/dashboard/extra')).toEqual({ matched: false, params: {} });
    expect(matchPath('/boards/:id', '/boards')).toEqual({ matched: false, params: {} });
  });

  it('extracts route parameter from parameterized paths', () => {
    const res = matchPath('/boards/:boardId', '/boards/123e4567-e89b-12d3-a456-426614174000');
    expect(res.matched).toBe(true);
    expect(res.params).toEqual({ boardId: '123e4567-e89b-12d3-a456-426614174000' });
  });

  it('extracts multiple route parameters correctly', () => {
    const res = matchPath('/boards/:boardId/members/:userId', '/boards/board-1/members/user-2');
    expect(res.matched).toBe(true);
    expect(res.params).toEqual({ boardId: 'board-1', userId: 'user-2' });
  });
});

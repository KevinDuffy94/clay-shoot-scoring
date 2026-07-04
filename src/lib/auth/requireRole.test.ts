import { describe, it, expect } from 'vitest';
import { requireRole } from './requireRole';

const adminUser = { id: 'u1', role: 'ADMIN' as const, clubId: 'club-1' };
const shooterUser = { id: 'u2', role: 'SHOOTER' as const, clubId: 'club-1' };

describe('requireRole', () => {
  it('returns unauthorized (401) when there is no session', () => {
    const result = requireRole(null, ['ADMIN']);
    expect(result).toEqual({ authorized: false, status: 401, message: 'Not authenticated' });
  });

  it('returns forbidden (403) when role is not in allowed list', () => {
    const result = requireRole({ user: shooterUser }, ['ADMIN']);
    expect(result).toEqual({ authorized: false, status: 403, message: 'Insufficient permissions' });
  });

  it('returns authorized with the user when role matches', () => {
    const result = requireRole({ user: adminUser }, ['ADMIN']);
    expect(result).toEqual({ authorized: true, user: adminUser });
  });

  it('allows multiple acceptable roles', () => {
    const result = requireRole({ user: shooterUser }, ['ADMIN', 'SHOOTER']);
    expect(result).toEqual({ authorized: true, user: shooterUser });
  });
});

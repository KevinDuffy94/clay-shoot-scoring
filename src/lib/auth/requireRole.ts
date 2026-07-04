import type { Role } from '@prisma/client';

export type { Role };

export type SessionUser = {
  id: string;
  role: Role;
  clubId: string | null;
};

export type SessionLike = {
  user: SessionUser;
};

export type RequireRoleResult =
  | { authorized: true; user: SessionUser }
  | { authorized: false; status: 401 | 403; message: string };

export function requireRole(session: SessionLike | null, allowed: Role[]): RequireRoleResult {
  if (!session) {
    return { authorized: false, status: 401, message: 'Not authenticated' };
  }
  if (!allowed.includes(session.user.role)) {
    return { authorized: false, status: 403, message: 'Insufficient permissions' };
  }
  return { authorized: true, user: session.user };
}

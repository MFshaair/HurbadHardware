import type { Role } from '@prisma/client';
import type { Session } from 'next-auth';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { ROLE_RANK, hasStrongAmr } from '@/lib/action';
import { AppError } from '@/lib/errors';

export { ROLE_RANK, hasStrongAmr };
export type StaffLevel = 'STAFF' | 'MANAGER' | 'ADMIN';

export function roleRank(role: Role | null | undefined): number {
  return role ? ROLE_RANK[role] : -1;
}

const SIGN_IN = '/en/sign-in?next=/admin';

/**
 * Layout gate for every /admin route: signed in, strong amr (ADR-003 — an OTP-only session may
 * never reach staff tooling), and role re-read fresh from the DB rather than trusted from the
 * session's JWT claim, so a just-demoted or just-blocked staff member loses admin access
 * immediately rather than only after the session's own periodic re-check (sessionVersion).
 */
export async function getAdminSession(): Promise<Session> {
  const session = await auth();
  if (!session?.user.id || !hasStrongAmr(session.user.amr)) redirect(SIGN_IN);
  const dbUser = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBlocked: true, deletedAt: true },
  });
  if (!dbUser || dbUser.isBlocked || dbUser.deletedAt || roleRank(dbUser.role) < ROLE_RANK.STAFF) {
    redirect(SIGN_IN);
  }
  return { ...session, user: { ...session.user, role: dbUser.role } };
}

export async function requireRole(level: StaffLevel): Promise<Session> {
  const session = await getAdminSession();
  if (roleRank(session.user.role) < ROLE_RANK[level]) {
    throw new AppError('FORBIDDEN', `Requires ${level}`, undefined, 403);
  }
  return session;
}

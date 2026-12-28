import type { Role } from '@prisma/client';

/**
 * Pulled out of src/lib/action.ts so a genuinely client-safe module can import ROLE_RANK without
 * dragging in action.ts's own server-only imports (resolveRequestContext -> next/headers) — found
 * when src/components/admin/shell/nav.ts (imported by the client AdminSidebar) needed exactly
 * this constant and nothing else, and the production build failed across the whole admin shell
 * because of it.
 */
export const ROLE_RANK: Record<Role, number> = { CUSTOMER: 0, STAFF: 1, MANAGER: 2, ADMIN: 3 };

export function roleRank(role: Role | null | undefined): number {
  return role ? ROLE_RANK[role] : -1;
}

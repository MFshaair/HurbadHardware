import { vi } from 'vitest';
import type { Role, User } from '@prisma/client';
import { db } from '@/lib/db';
import type { ActionResult } from '@/lib/errors';

// `amr` lives on `session.user`, matching the real next-auth type augmentation
// (src/types/next-auth.d.ts, populated by auth.ts's session callback), not on the session root.
type FakeSession = {
  user: { id: string; role: Role; name?: string; email?: string; amr: string[] };
} | null;
let current: FakeSession = null;

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(async () => current),
  signIn: vi.fn(async () => undefined),
}));

// Every admin Server Action goes through createAction(), which resolves its ActionContext via
// resolveRequestContext() (auth() + cookies() + headers()). Mocking resolveRequestContext
// wholesale, instead of stubbing next/headers/next/cache piecemeal, is the pattern already
// established by tests/integration/cart/actions.test.ts, wishlist/queries.test.ts and
// orders/actions-wrappers.test.ts.
vi.mock('@/lib/action-context', () => ({
  resolveRequestContext: async () => ({
    userId: current?.user.id ?? null,
    role: current?.user.role ?? null,
    amr: current?.user.amr ?? [],
    locale: 'en' as const,
    currency: 'USD' as const,
    country: 'SO' as const,
    cartToken: 'tok_admin',
    ip: '127.0.0.1',
    requestId: 'req-admin',
  }),
}));

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
}));

export function mockSession(s: FakeSession) {
  current = s;
}

export async function seedStaff(): Promise<{ staff: User; manager: User; admin: User; customer: User }> {
  const mk = (role: Role, email: string) =>
    db.user.upsert({
      where: { email },
      create: { role, email, name: role, emailVerified: new Date() },
      update: {},
    });
  const [staff, manager, admin, customer] = await Promise.all([
    mk('STAFF', 'staff@test.local'),
    mk('MANAGER', 'manager@test.local'),
    mk('ADMIN', 'admin@test.local'),
    mk('CUSTOMER', 'customer@test.local'),
  ]);
  return { staff, manager, admin, customer };
}

export async function callAs<O>(
  role: Role | null,
  action: (raw: unknown) => Promise<ActionResult<O>>,
  input: unknown,
  opts: { amr?: string[]; user?: User } = {},
): Promise<ActionResult<O>> {
  if (role === null) {
    mockSession(null);
    return action(input);
  }
  const user =
    opts.user ??
    (await db.user.findFirst({ where: { role } })) ??
    (await db.user.create({ data: { role, email: `${role.toLowerCase()}-${Date.now()}@test.local` } }));
  mockSession({ user: { id: user.id, role, amr: opts.amr ?? ['email'] } });
  return action(input);
}

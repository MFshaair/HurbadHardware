import { vi } from 'vitest';
import type { Role } from '@prisma/client';
import type { ActionResult, ErrorCode } from '@/lib/errors';

export interface ActorSpec {
  userId: string | null;
  role: Role | null;
  cartToken?: string;
  amr?: string[];
  ip?: string;
}

/** Mutable holder read by the `@/lib/auth` and `@/lib/action-context` mocks installed below. */
export const currentActor: { value: ActorSpec } = { value: { userId: null, role: null } };

/**
 * Installs the mocks that let an action (or a raw `@/lib/auth-rbac` helper such as
 * `getAdminSession`) run outside a request. Call once per test file, at module scope, before
 * importing any action module.
 *
 * Mocks `@/lib/action-context`'s `resolveRequestContext` directly — the pattern already
 * established by `tests/integration/admin-ctx.ts` and referenced there as the one used by
 * `cart/actions.test.ts`, `wishlist/queries.test.ts` and `orders/actions-wrappers.test.ts` —
 * rather than stubbing `next/headers`'s `cookies()`/`headers()` piecemeal.
 */
export function installActorMocks(): void {
  vi.mock('@/lib/auth', () => ({
    auth: async () => {
      const a = currentActor.value;
      return a.userId
        ? {
            user: {
              id: a.userId,
              role: a.role ?? 'CUSTOMER',
              name: 'Test',
              email: null,
              image: null,
              amr: a.amr ?? ['otp'],
            },
          }
        : null;
    },
    signIn: async () => undefined,
  }));
  vi.mock('@/lib/action-context', () => ({
    resolveRequestContext: async () => {
      const a = currentActor.value;
      return {
        userId: a.userId,
        role: a.role,
        amr: a.amr ?? ['otp'],
        locale: 'en' as const,
        currency: 'USD' as const,
        country: 'SO' as const,
        cartToken: a.cartToken ?? 'cart-token-none',
        ip: a.ip ?? '203.0.113.1',
        requestId: 'test-request',
      };
    },
  }));
  vi.mock('next/cache', () => ({
    unstable_cache: (fn: unknown) => fn,
    revalidateTag: () => undefined,
    revalidatePath: () => undefined,
  }));
  // `getAdminSession`/`requireRole` (src/lib/auth-rbac.ts) call `next/navigation`'s `redirect()`
  // on denial, which Next's real implementation throws as an internal `NEXT_REDIRECT` digest —
  // not inspectable from a test. Mocked the same way as
  // `tests/integration/admin/layout-gate.test.ts` so a denial is assertable by URL.
  vi.mock('next/navigation', () => ({
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`);
    },
  }));
}

export async function callAsUser<O>(
  actor: ActorSpec,
  action: (raw: unknown) => Promise<ActionResult<O>>,
  input: unknown = {},
): Promise<ActionResult<O>> {
  const previous = currentActor.value;
  currentActor.value = actor;
  try {
    return await action(input);
  } finally {
    currentActor.value = previous;
  }
}

/** Asserts the action refused, and that it refused with one of the expected codes (never INTERNAL). */
export function expectDenied<O>(result: ActionResult<O>, ...codes: ErrorCode[]): void {
  if (result.ok) throw new Error(`expected denial, got ok: ${JSON.stringify(result.data)}`);
  if (!codes.includes(result.error.code)) {
    throw new Error(`expected one of ${codes.join('|')}, got ${result.error.code}: ${result.error.message}`);
  }
}

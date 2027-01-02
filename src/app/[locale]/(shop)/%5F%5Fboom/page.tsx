import { notFound } from 'next/navigation';
import { isFakeMode } from '@/lib/env';

/**
 * Test-only: forces the (shop) error boundary so tests/e2e/security.spec.ts can inspect it.
 * 404 outside fake mode, same convention as src/app/%5F%5Ffake/guard.ts's assertFakeMode — kept
 * locale-prefixed (not under __fake) so it goes through the real locale layout's error.tsx, the
 * thing this test actually verifies.
 */
export default function BoomPage(): never {
  if (!isFakeMode()) notFound();
  throw new Error(
    'Intentional failure for the error-boundary leak test: DATABASE_URL=postgres://secret@host/db',
  );
}

export const dynamic = 'force-dynamic';

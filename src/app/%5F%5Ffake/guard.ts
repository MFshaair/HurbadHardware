import { notFound } from 'next/navigation';
import { env, isFakeMode } from '@/lib/env';

/** 12 §3 — every route under src/app/__fake is 404 outside fake mode, and in production. */
export function assertFakeMode(): void {
  if (!isFakeMode() || env.APP_ENV === 'production') notFound();
}

export function fakeModeOr404(): Response | null {
  return !isFakeMode() || env.APP_ENV === 'production' ? new Response('Not found', { status: 404 }) : null;
}

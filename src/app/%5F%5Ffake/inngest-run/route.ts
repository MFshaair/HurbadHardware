import type { NotificationRequestedData } from '@/lib/inngest/events';
import { dispatch } from '@/features/notifications/service';
import { fakeInngestEvents, resetFakeInngestEvents } from '@tests/fakes/fake-inngest';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Test-only stand-in for the Inngest Dev Server: in PROVIDER_MODE=fake, `inngest.send` only
 * records the event in memory (src/lib/inngest/client.ts), so nothing actually runs the handler
 * a real Inngest worker would invoke. Playwright journeys have no dev server to poll
 * /api/inngest, so this drains the recorded events and runs the one handler observable through
 * /__fake/messages (notification dispatch) directly, via the same `dispatch()` the real
 * notify/dispatch function calls.
 */
export async function POST(): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const events = fakeInngestEvents();
  let dispatched = 0;
  for (const event of events) {
    if (event.name === 'notification/requested') {
      await dispatch(event.data as NotificationRequestedData);
      dispatched += 1;
    }
  }
  resetFakeInngestEvents();

  return new Response(JSON.stringify({ ok: true, dispatched }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

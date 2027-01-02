import type { NotificationRequestedData } from '@/lib/inngest/events';
import { dispatch } from '@/features/notifications/service';
import { notifyBackInStock } from '@/features/stock-alerts';
import { fakeInngestEvents, resetFakeInngestEvents } from '@tests/fakes/fake-inngest';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Test-only stand-in for the Inngest Dev Server: in PROVIDER_MODE=fake, `inngest.send` only
 * records the event in memory (src/lib/inngest/client.ts), so nothing actually runs the handler
 * a real Inngest worker would invoke. Playwright journeys have no dev server to poll
 * /api/inngest, so this drains the recorded events and runs, directly, the same business logic
 * each handler calls: `dispatch()` for `notification/requested` (observable through
 * /__fake/messages), and `notifyBackInStock()` for `inventory/restocked` (stock-back-in-stock.ts's
 * own handler — itself calls `dispatch()`, so its messages land in /__fake/messages too).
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
    } else if (event.name === 'inventory/restocked') {
      await notifyBackInStock((event.data as { variantId: string }).variantId);
      dispatched += 1;
    }
  }
  resetFakeInngestEvents();

  return new Response(JSON.stringify({ ok: true, dispatched }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

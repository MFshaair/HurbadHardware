import { EventSchemas, Inngest } from 'inngest';
import { env } from '@/lib/env';
import type { Events } from './events';
import { recordFakeInngestEvent } from '@tests/fakes/fake-inngest';

export const inngest = new Inngest({
  id: 'hurbad',
  schemas: new EventSchemas().fromRecord<Events>(),
  eventKey: env.INNGEST_EVENT_KEY,
  // In tests and fake mode there is no Inngest dev server; events are captured by mocks.
  isDev: env.APP_ENV === 'development' || env.APP_ENV === 'test',
});

/**
 * PROVIDER_MODE=fake (every test run, and local dev without `pnpm inngest:dev`): never attempt
 * network I/O. Mirrors src/lib/providers.ts's fake-adapter selection for every other external
 * integration ("Provider integrations are behind adapters... never hit real providers from tests").
 */
type FakeInngestSentEventShape = Parameters<typeof recordFakeInngestEvent>[0];

if (env.PROVIDER_MODE === 'fake') {
  inngest.send = (payload: unknown) => {
    const events = Array.isArray(payload) ? payload : [payload];
    for (const event of events) recordFakeInngestEvent(event as FakeInngestSentEventShape);
    return Promise.resolve({ ids: events.map((_, i) => `fake-evt-${Date.now()}-${i}`) });
  };
}

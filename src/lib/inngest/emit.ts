import { inngest } from './client';
import type { Events } from './events';
import { logger } from '@/lib/logger';

/**
 * Generic post-commit event emit for features other than orders (inventory, currency, …).
 * `src/features/orders/events.ts`'s `emitDomainEvent(event: DomainEvent)` is the order-specific
 * equivalent — its signature is frozen (Phase 3 call sites in orders/service.ts already use it)
 * and its body now also calls `inngest.send` directly; this helper is for every other caller.
 */
export async function emitEvent<K extends keyof Events>(name: K, data: Events[K]['data']): Promise<void> {
  try {
    await inngest.send({ name, data } as never);
  } catch (err) {
    // Events are emitted after commit; a failed emit must not fail the request. Reconcile crons converge.
    logger.error('inngest.send failed', { err, event: name });
  }
}

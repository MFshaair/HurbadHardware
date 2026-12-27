import { logger } from '@/lib/logger';

export type DomainEventName = 'order/paid' | 'order/confirmed' | 'order/delivered' | 'order/cancelled';
export interface DomainEvent {
  name: DomainEventName;
  data: { orderId: string; orderNumber: string };
}

/**
 * Phase 3: log only. Phase 4 replaces the body with `inngest.send({ name, data })`.
 * The signature MUST NOT change — call sites in orders/service.ts are already correct.
 */
export function emitDomainEvent(event: DomainEvent): Promise<void> {
  logger.info('domain event emitted', { event: event.name, ...event.data });
  return Promise.resolve();
}

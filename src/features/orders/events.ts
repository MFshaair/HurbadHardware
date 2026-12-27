import { inngest } from '@/lib/inngest/client';

export type DomainEventName = 'order/paid' | 'order/confirmed' | 'order/delivered' | 'order/cancelled';
export interface DomainEvent {
  name: DomainEventName;
  data: { orderId: string; orderNumber: string };
}

/**
 * Phase 4: emits the real Inngest event. Signature unchanged from the Phase 3 stub — call
 * sites in orders/service.ts are already correct.
 */
export async function emitDomainEvent(event: DomainEvent): Promise<void> {
  await inngest.send({ name: event.name, data: event.data });
}

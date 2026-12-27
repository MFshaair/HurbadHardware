import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { db } from '@/lib/db';
import { commitReservations } from '@/features/inventory';
import { requestNotification } from '@/features/notifications';
import { env } from '@/lib/env';
import { formatMoney } from '@/lib/money';

const PAID_STATUSES = new Set(['CONFIRMED', 'PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);

export async function ordersPostPaymentHandler({
  event,
  step,
}: {
  event: { data: { orderId: string; orderNumber: string } };
  step: StepLike;
}) {
  const order = await db.order.findUnique({
    where: { id: event.data.orderId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      locale: true,
      userId: true,
      contactName: true,
      totalMinor: true,
      currency: true,
      warehouseId: true,
    },
  });
  if (!order) return { skipped: 'NOT_FOUND' as const };
  if (!PAID_STATUSES.has(order.status)) return { skipped: 'NOT_PAID' as const };

  // Idempotent: commitReservations is a no-op when every reservation is already COMMITTED.
  // 05 §1's transition() already calls it inside the same transaction as the status update; this
  // is the safety net for a process that died after commit but before this event was sent.
  await step.run('commit-reservations', () =>
    db.$transaction((tx) =>
      commitReservations(
        tx,
        { id: order.id, orderNumber: order.orderNumber, warehouseId: order.warehouseId },
        null,
      ),
    ),
  );

  await step.run('request-confirmation', () =>
    requestNotification({
      templateKey: 'ORDER_CONFIRMED',
      userId: order.userId ?? undefined,
      orderId: order.id,
      locale: order.locale,
      vars: {
        orderNumber: order.orderNumber,
        name: order.contactName,
        total: formatMoney({ amount: order.totalMinor, currency: order.currency }, order.locale),
        trackUrl: `${env.NEXT_PUBLIC_APP_URL}/${order.locale}/track?order=${order.orderNumber}`,
      },
      dedupeKey: `ORDER_CONFIRMED:${order.id}`,
    }),
  );

  return { committed: true };
}

export const ordersPostPayment = inngest.createFunction(
  { id: 'orders/post-payment', retries: 3 },
  { event: 'order/paid' },
  ordersPostPaymentHandler,
);

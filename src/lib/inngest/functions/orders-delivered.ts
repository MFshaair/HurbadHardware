import { inngest } from '../client';
import type { StepLike } from '../step-like';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { earnForOrder } from '@/features/loyalty';
import { requestNotification } from '@/features/notifications';

export const REVIEW_REQUEST_DELAY = '3d';

const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  locale: true,
  userId: true,
  items: {
    select: { productId: true, variant: { select: { product: { select: { slug: true } } } } },
    take: 1,
  },
} as const;

interface DeliveredOrder {
  id: string;
  orderNumber: string;
  status: string;
  locale: 'en' | 'so';
  userId: string | null;
  items: { variant: { product: { slug: string } } }[];
}

export function reviewUrlForOrder(order: DeliveredOrder): string | null {
  const slug = order.items[0]?.variant.product.slug;
  return slug ? `${env.NEXT_PUBLIC_APP_URL}/${order.locale}/p/${slug}#write-review` : null;
}

export async function ordersDeliveredHandler({
  event,
  step,
}: {
  event: { data: { orderId: string; orderNumber: string } };
  step: StepLike;
}) {
  const order = (await db.order.findUnique({
    where: { id: event.data.orderId },
    select: ORDER_SELECT,
  })) as DeliveredOrder | null;
  if (!order?.userId) return { pointsEarned: 0, reviewRequested: false };

  const pointsEarned = await step.run('earn-loyalty', () => earnForOrder(order.id));

  await step.sleep('wait-before-review-request', REVIEW_REQUEST_DELAY);

  // Re-read: three days later the order may have been refunded, and REVIEW_REQUEST is a MARKETING template.
  const fresh = (await db.order.findUnique({
    where: { id: order.id },
    select: ORDER_SELECT,
  })) as DeliveredOrder | null;
  const reviewUrl = fresh?.status === 'DELIVERED' ? reviewUrlForOrder(fresh) : null;
  if (!reviewUrl) return { pointsEarned, reviewRequested: false };

  await step.run('request-review', () =>
    requestNotification({
      templateKey: 'REVIEW_REQUEST',
      userId: order.userId ?? undefined,
      orderId: order.id,
      locale: order.locale,
      vars: { orderNumber: order.orderNumber, reviewUrl },
      dedupeKey: `REVIEW_REQUEST:${order.id}`,
    }),
  );
  return { pointsEarned, reviewRequested: true };
}

export const ordersDelivered = inngest.createFunction(
  { id: 'orders/delivered', retries: 3 },
  { event: 'order/delivered' },
  ordersDeliveredHandler,
);

import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { resolveRequestContext } from '@/lib/action-context';
import { assertOrderAccess } from '@/features/orders';
import { listAvailablePaymentMethods, maskPhone } from '@/features/payments';
import { redirect } from '@/lib/i18n/navigation';
import { PayClient } from '@/components/checkout/PayClient';

export const dynamic = 'force-dynamic';
export const maxDuration = 90; // 05 §5.1

export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string; locale: 'en' | 'so' }>;
  searchParams: Promise<{ ret?: string }>;
}) {
  const { orderId } = await params;
  const { ret } = await searchParams;
  const ctx = await resolveRequestContext();

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      deliveryZone: { select: { codEnabled: true } },
    },
  });
  if (!order) notFound();
  assertOrderAccess(order, { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken });

  if (order.status !== 'PENDING_PAYMENT' && order.status !== 'PAYMENT_FAILED') {
    redirect({ href: `/order/${order.orderNumber}/confirmation`, locale: ctx.locale });
    return;
  }

  const payment = order.payments[0];
  if (payment === undefined) {
    redirect({ href: `/order/${order.orderNumber}/confirmation`, locale: ctx.locale });
    return;
  }

  const methods = await listAvailablePaymentMethods({
    country: order.country,
    displayCurrency: order.currency,
    totalUsdCents: order.totalUsdCents,
    fulfilmentType: order.fulfilmentType,
    codEnabled: order.deliveryZone?.codEnabled ?? false,
    locale: ctx.locale,
  });

  return (
    <PayClient
      orderId={order.id}
      orderNumber={order.orderNumber}
      methods={methods}
      autoRedirect={ret !== '1'}
      payment={{
        id: payment.id,
        kind: payment.checkoutUrl !== null ? 'redirect' : 'push',
        status: payment.status,
        checkoutUrl: payment.checkoutUrl,
        method: payment.method,
        maskedPayerPhone: payment.payerPhone === null ? null : maskPhone(payment.payerPhone),
        expiresAt: payment.expiresAt?.toISOString() ?? null,
      }}
    />
  );
}

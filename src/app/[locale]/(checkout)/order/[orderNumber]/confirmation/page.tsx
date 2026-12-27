import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CheckCircle2 } from 'lucide-react';
import { resolveRequestContext } from '@/lib/action-context';
import { assertOrderAccess, getOrderByNumber, toOrderDetailDTO } from '@/features/orders';
import { formatMoney } from '@/lib/money';
import { OrderNumberCopy } from '@/components/checkout/OrderNumberCopy';
import { ConfirmationActions } from '@/components/checkout/ConfirmationActions';

export const dynamic = 'force-dynamic';

export default async function ConfirmationPage({
  params,
}: {
  params: Promise<{ orderNumber: string; locale: 'en' | 'so' }>;
}) {
  const { orderNumber, locale } = await params;
  const ctx = await resolveRequestContext();

  const aggregate = await getOrderByNumber(orderNumber);
  if (!aggregate) notFound();
  assertOrderAccess(aggregate, { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken });

  const order = toOrderDetailDTO(aggregate, { locale });
  const t = await getTranslations('order');
  const contact = aggregate.contactEmail ?? aggregate.contactPhone;
  const codPending = order.payments.some((p) => p.method === 'COD' && p.status === 'PENDING');

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8">
      <div className="space-y-2 text-center">
        <CheckCircle2 aria-hidden className="mx-auto size-12 text-primary" />
        <h1 className="text-2xl font-semibold">{t('confirmation.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('confirmation.number')}</p>
        <OrderNumberCopy orderNumber={order.orderNumber} />
        <p className="text-sm text-muted-foreground">{t('confirmation.notified', { contact })}</p>
      </div>

      <p className="rounded-lg border p-3 text-center" data-testid="payment-state">
        {order.paidAt !== null
          ? t('confirmation.paid')
          : codPending
            ? t('confirmation.pendingCod')
            : t('confirmation.pendingPayment')}
      </p>

      <section>
        <h2 className="mb-2 font-semibold">{t('confirmation.items')}</h2>
        <ul className="space-y-2">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 text-sm">
              <span className="truncate">
                {item.name} <span aria-hidden>{'·'}</span> {item.variantLabel} <span aria-hidden>{'×'}</span>{' '}
                {item.quantity}
              </span>
              <span className="shrink-0">{formatMoney(item.lineTotal, locale)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t pt-3 font-semibold">
          <span />
          <span>{formatMoney(order.totals.total, locale)}</span>
        </p>
      </section>

      <section className="text-sm">
        <h2 className="mb-1 font-semibold">
          {order.fulfilment.type === 'PICKUP' ? t('confirmation.pickupAt') : t('confirmation.deliverTo')}
        </h2>
        {order.fulfilment.type === 'PICKUP' ? (
          <p>
            {order.fulfilment.pickup?.name} <span aria-hidden>{'·'}</span> {order.fulfilment.pickup?.city}
            {order.fulfilment.pickup?.hours !== null && order.fulfilment.pickup !== undefined ? (
              <>
                {' '}
                <span aria-hidden>{'·'}</span> {order.fulfilment.pickup.hours}
              </>
            ) : (
              ''
            )}
          </p>
        ) : (
          <p>
            {Object.values(order.fulfilment.address ?? {})
              .filter((v): v is string => typeof v === 'string' && v !== '')
              .join(' · ')}
          </p>
        )}
      </section>

      <ConfirmationActions order={order} />
    </div>
  );
}

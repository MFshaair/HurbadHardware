import Image from 'next/image';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import type { OrderDetailDTO } from '@/features/orders';
import { OrderTimeline } from '@/components/orders/order-timeline';
import { CancelOrderButton } from './cancel-order-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatMoney, type Locale } from '@/lib/money';
import { storage } from '@/lib/providers';

export async function OrderDetail({ order }: { order: OrderDetailDTO }) {
  const [t, tOrder, format, locale] = await Promise.all([
    getTranslations('account.orders'),
    getTranslations('order'),
    getFormatter(),
    getLocale(),
  ]);
  const loc = locale as Locale;
  const address = order.fulfilment.address;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-mono text-lg font-semibold">{order.orderNumber}</h2>
          <p className="text-sm text-ink-2 dark:text-on-dark-2">
            {format.dateTime(new Date(order.createdAt), {
              dateStyle: 'long',
              timeZone: 'Africa/Nairobi',
            })}
          </p>
          <Badge className="mt-2">{tOrder(`status.${order.status}`)}</Badge>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <a href={order.invoiceUrl} target="_blank" rel="noopener noreferrer">
              {t('invoice')}
            </a>
          </Button>
          {order.canCancel ? <CancelOrderButton orderNumber={order.orderNumber} /> : null}
        </div>
      </header>

      <section aria-labelledby="items-h">
        <h3 id="items-h" className="font-display text-lg font-bold">
          {t('items')}
        </h3>
        <ul className="mt-3 divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
          {order.items.map((i) => (
            <li key={i.id} className="flex gap-4 p-4">
              <div className="relative h-16 w-16 flex-none overflow-hidden rounded-md bg-soft dark:bg-night-3">
                {i.imageKey ? (
                  <Image
                    src={storage.publicUrl(i.imageKey)}
                    alt={i.name}
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{i.name}</p>
                <p className="text-sm text-ink-2 dark:text-on-dark-2">{i.variantLabel}</p>
                <p className="font-mono text-xs text-ink-3 dark:text-on-dark-3">{i.sku}</p>
                {i.serialNumbers.length > 0 ? (
                  <p className="mt-1 font-mono text-xs text-ink-3 dark:text-on-dark-3">
                    {t('serials', { serials: i.serialNumbers.join(', ') })}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-ink-3 dark:text-on-dark-3">
                  {t('warranty', { months: i.warrantyMonths })}
                </p>
              </div>
              <div className="flex-none text-end">
                <p className="text-sm text-ink-2 dark:text-on-dark-2">
                  {t('quantity', { count: i.quantity })}
                </p>
                <p className="font-display font-semibold">{formatMoney(i.lineTotal, loc)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="totals-h"
        className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
      >
        <h3 id="totals-h" className="font-display text-lg font-bold">
          {t('totals')}
        </h3>
        <dl className="mt-3 space-y-1 text-sm">
          <Row label={t('subtotal')} value={formatMoney(order.totals.subtotal, loc)} />
          {order.totals.discount.amount > 0 ? (
            <Row label={t('discount')} value={`− ${formatMoney(order.totals.discount, loc)}`} />
          ) : null}
          {order.totals.loyaltyDiscount.amount > 0 ? (
            <Row label={t('loyalty')} value={`− ${formatMoney(order.totals.loyaltyDiscount, loc)}`} />
          ) : null}
          {order.totals.shipping !== null ? (
            <Row label={t('shipping')} value={formatMoney(order.totals.shipping, loc)} />
          ) : null}
          <Row label={t('tax')} value={formatMoney(order.totals.tax, loc)} />
          <div className="flex justify-between border-t border-hairline pt-2 font-display text-base font-bold dark:border-hairline-dark">
            <dt>{t('total')}</dt>
            <dd>{formatMoney(order.totals.total, loc)}</dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="fulfilment-h"
        className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
      >
        <h3 id="fulfilment-h" className="font-display text-lg font-bold">
          {t(order.fulfilment.type === 'PICKUP' ? 'pickup' : 'delivery')}
        </h3>
        {order.fulfilment.type === 'PICKUP' && order.fulfilment.pickup ? (
          <p className="mt-2 text-sm text-ink-2 dark:text-on-dark-2">
            {[order.fulfilment.pickup.name, order.fulfilment.pickup.city].join(', ')}
          </p>
        ) : address ? (
          <address className="mt-2 text-sm text-ink-2 not-italic dark:text-on-dark-2">
            {address.fullName}
            <br />
            {[address.street, address.district, address.city].filter(Boolean).join(', ')}
            <br />
            {address.landmark}
          </address>
        ) : null}
      </section>

      <section aria-labelledby="timeline-h">
        <h3 id="timeline-h" className="font-display text-lg font-bold">
          {t('timeline')}
        </h3>
        <div className="mt-3">
          <OrderTimeline timeline={order.timeline} shipments={order.shipments} current={order.status} />
        </div>
      </section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink-2 dark:text-on-dark-2">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

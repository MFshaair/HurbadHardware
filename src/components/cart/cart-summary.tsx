'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Separator } from '@/components/ui/separator';
import { formatMoney, type Money } from '@/lib/money';
import type { CartTotalsDTO } from '@/features/cart';

function Row({
  label,
  value,
  muted = false,
  testId,
}: {
  label: string;
  value: string;
  muted?: boolean;
  testId?: string;
}) {
  return (
    <div
      className={`flex justify-between text-sm ${muted ? 'text-ink-2 dark:text-on-dark-2' : 'text-ink dark:text-on-dark'}`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

export function CartSummary({
  totals,
  itemCount,
  children,
}: {
  totals: CartTotalsDTO;
  itemCount: number;
  children?: ReactNode;
}) {
  const t = useTranslations('cart');
  const money = (m: Money) => formatMoney(m);

  return (
    <section
      aria-labelledby="cart-summary-heading"
      className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
    >
      <h2 id="cart-summary-heading" className="font-display text-lg font-semibold text-ink dark:text-on-dark">
        {t('summary')}
      </h2>
      <dl className="mt-3 space-y-2">
        <Row label={t('itemCount', { count: itemCount })} value={money(totals.subtotal)} />
        {totals.discount.amount > 0 && (
          <Row label={t('discount')} value={`− ${money(totals.discount)}`} testId="cart-discount" />
        )}
        {totals.loyaltyDiscount.amount > 0 && (
          <Row label={t('loyaltyDiscount')} value={`− ${money(totals.loyaltyDiscount)}`} />
        )}
        <Row
          label={t('shipping')}
          value={totals.shipping === null ? t('shippingAtCheckout') : money(totals.shipping)}
          muted={totals.shipping === null}
        />
        {totals.tax.amount > 0 && <Row label={t('tax')} value={money(totals.tax)} muted />}
      </dl>
      <Separator className="my-2" />
      <dl className="flex justify-between font-display text-lg font-semibold text-ink dark:text-on-dark">
        <dt>{t('total')}</dt>
        <dd data-testid="cart-total" className="tabular-nums">
          {money(totals.total)}
        </dd>
      </dl>
      {totals.freeShippingRemaining !== null && totals.freeShippingRemaining.amount > 0 && (
        <p className="mt-3 rounded-md bg-soft p-2 text-sm text-ink-2 dark:bg-night-3 dark:text-on-dark-2">
          {t('freeShippingRemaining', { amount: money(totals.freeShippingRemaining) })}
        </p>
      )}
      {children}
    </section>
  );
}

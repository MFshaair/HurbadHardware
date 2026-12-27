'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import type { CartDTO } from '@/features/cart';
import { formatMoney, type Money } from '@/lib/money';
import { Button } from '@/components/ui/button';

export function OrderSummary({
  cart,
  chargeTotal,
  collapsibleOnMobile = true,
}: {
  cart: CartDTO;
  chargeTotal: Money | null;
  collapsibleOnMobile?: boolean;
}) {
  const t = useTranslations('checkout');
  const tc = useTranslations('cart');
  const [open, setOpen] = useState(!collapsibleOnMobile);
  const total = chargeTotal ?? cart.totals.total;

  return (
    <aside className="rounded-lg border p-4 lg:sticky lg:top-6" aria-label={t('summary')}>
      {collapsibleOnMobile && (
        <Button
          variant="ghost"
          className="w-full justify-between lg:hidden"
          onClick={() => {
            setOpen((v) => !v);
          }}
          aria-expanded={open}
        >
          {open ? t('summaryHide') : t('summaryShow')}
          <span className="tabular-nums">{formatMoney(total)}</span>
        </Button>
      )}
      <div className={open ? 'block' : 'hidden lg:block'}>
        <h2 className="mb-3 font-semibold">{t('summary')}</h2>
        <ul className="space-y-3">
          {cart.lines.map((line) => (
            <li key={line.id} className="flex gap-3">
              {line.image && (
                <Image
                  src={line.image.url}
                  alt={line.image.alt}
                  width={56}
                  height={56}
                  className="rounded bg-muted object-contain"
                  sizes="56px"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{line.name}</p>
                <p className="text-xs text-muted-foreground">
                  {line.variantLabel} <span aria-hidden>{'·'}</span> {line.quantity}
                </p>
              </div>
              <span className="text-sm tabular-nums">{formatMoney(line.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1 border-t pt-4 text-sm">
          <Row label={tc('subtotal')} money={cart.totals.subtotal} />
          {cart.totals.discount.amount > 0 && (
            <Row label={tc('discount')} money={cart.totals.discount} negative />
          )}
          {cart.totals.loyaltyDiscount.amount > 0 && (
            <Row label={tc('loyaltyDiscount')} money={cart.totals.loyaltyDiscount} negative />
          )}
          {cart.totals.shipping !== null && <Row label={tc('shipping')} money={cart.totals.shipping} />}
          <Row label={tc('tax')} money={cart.totals.tax} />
        </dl>
        <div className="mt-3 flex items-baseline justify-between border-t pt-3">
          <span className="font-semibold">{t('review.totalCharged')}</span>
          <span className="text-lg font-semibold tabular-nums">{formatMoney(total)}</span>
        </div>
      </div>
    </aside>
  );
}

function Row({ label, money, negative = false }: { label: string; money: Money; negative?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">
        {negative && '−'}
        {formatMoney(money)}
      </dd>
    </div>
  );
}

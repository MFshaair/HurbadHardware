'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { placeOrder } from '@/features/checkout/actions';
import type { CheckoutStateDTO, PlaceOrderResult } from '@/features/checkout';
import { useRouter } from '@/lib/i18n/navigation';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/lib/money';

export function ReviewStep({
  state,
  payerPhone,
  onPlaced,
}: {
  state: CheckoutStateDTO;
  payerPhone: string;
  onPlaced: (result: PlaceOrderResult) => void;
}) {
  const t = useTranslations('checkout.review');
  const locale = useLocale() as 'en' | 'so';
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const method = state.paymentMethods.find((m) => m.method === state.session.paymentMethod) ?? null;
  const pickup = state.pickupLocations.find((p) => p.id === state.session.pickupWarehouseId) ?? null;
  const total = state.session.chargeTotal ?? state.cart.totals.total;

  const onPlace = () => {
    setServerError(null);
    startTransition(async () => {
      const res = await placeOrder({ payerPhone: payerPhone === '' ? undefined : payerPhone });
      if (!res.ok) {
        setServerError(res.error.message);
        return;
      }
      onPlaced(res.data);
      const { payment, orderId, orderNumber } = res.data;
      // 05 §7: immediate results skip the pay page entirely.
      if (payment.kind === 'immediate') router.push(`/order/${orderNumber}/confirmation`);
      else router.push(`/checkout/pay/${orderId}`);
    });
  };

  return (
    <div className="space-y-5">
      <h3 className="sr-only">{t('title')}</h3>
      {serverError !== null && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm">
          {serverError}
        </p>
      )}

      <section>
        <h4 className="mb-2 text-sm font-semibold">{t('items')}</h4>
        <ul className="space-y-1 text-sm">
          {state.cart.lines.map((line) => (
            <li key={line.id} className="flex justify-between gap-3">
              <span className="truncate">
                <span>{line.name}</span> <span aria-hidden>{'·'}</span> {line.variantLabel}{' '}
                <span aria-hidden>{'×'}</span> {line.quantity}
              </span>
              <span className="shrink-0">{formatMoney(line.lineTotal, locale)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="text-sm">
        <h4 className="mb-1 font-semibold">{t('contact')}</h4>
        <p>
          {state.session.contactName} <span aria-hidden>{'·'}</span> {state.session.contactPhone}
        </p>
      </section>

      <section className="text-sm">
        <h4 className="mb-1 font-semibold">
          {state.session.fulfilmentType === 'PICKUP' ? t('pickupAt') : t('deliverTo')}
        </h4>
        {state.session.fulfilmentType === 'PICKUP' ? (
          <p>
            {pickup?.name} <span aria-hidden>{'·'}</span> {pickup?.city}
            {pickup?.address !== null && pickup !== null ? (
              <>
                {' '}
                <span aria-hidden>{'·'}</span> {pickup.address}
              </>
            ) : (
              ''
            )}
          </p>
        ) : (
          <p>
            {[
              state.session.address?.city,
              state.session.address?.district,
              state.session.address?.street,
              state.session.address?.landmark,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </section>

      <section className="text-sm">
        <h4 className="mb-1 font-semibold">{t('method')}</h4>
        <p>{method?.displayName}</p>
      </section>

      <div className="flex items-baseline justify-between rounded-lg border p-3">
        <span className="font-semibold">{t('totalCharged')}</span>
        <span className="text-xl font-semibold" data-testid="total-charged">
          {formatMoney(total, locale)}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('totalChargedHint', { amount: formatMoney(total, locale) })}
      </p>
      <p className="text-xs text-muted-foreground">{t('terms')}</p>

      <Button type="button" size="lg" onClick={onPlace} disabled={pending} data-testid="place-order">
        {pending ? t('placing') : t('place')}
      </Button>
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import type { PaymentMethod } from '@prisma/client';
import { saveCheckoutPayment } from '@/features/checkout/actions';
import type { CheckoutStateDTO } from '@/features/checkout';
import { useStore } from '@/components/layout/store-context';
import { PhoneInput } from '@/components/forms/phone-input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { PaymentMethodPicker } from './PaymentMethodPicker';
import { LoyaltySlider } from './LoyaltySlider';

export function PaymentStep({
  state,
  // The real PhoneInput has no controlled `value` prop (03 §note on checkout/AddressForm), so a
  // previously-entered payer phone can't be redisplayed here — only onPayerPhoneChange is used.
  payerPhone: _payerPhone,
  onPayerPhoneChange,
  onSaved,
}: {
  state: CheckoutStateDTO;
  payerPhone: string;
  onPayerPhoneChange: (v: string) => void;
  onSaved: (state: CheckoutStateDTO) => void;
}) {
  const t = useTranslations('checkout.payment');
  const tc = useTranslations('checkout');
  const { country } = useStore();
  const [method, setMethod] = useState<PaymentMethod | null>(state.session.paymentMethod);
  const [points, setPoints] = useState(state.session.loyaltyPointsToRedeem);
  const [notes, setNotes] = useState(state.session.notes ?? '');
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selected = state.paymentMethods.find((m) => m.method === method) ?? null;

  const onContinue = () => {
    if (method === null) return;
    setServerError(null);
    startTransition(async () => {
      const res = await saveCheckoutPayment({
        paymentMethod: method,
        loyaltyPointsToRedeem: points,
        notes: notes === '' ? undefined : notes,
      });
      if (res.ok) onSaved(res.data);
      else setServerError(res.error.message);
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

      <PaymentMethodPicker methods={state.paymentMethods} value={method} onChange={setMethod} />

      {selected?.requiresPayerPhone === true && (
        <div>
          <PhoneInput
            label={t('payerPhone')}
            defaultCountry={country}
            hint={t('payerPhoneHint')}
            onChange={({ e164 }) => {
              onPayerPhoneChange(e164 ?? '');
            }}
          />
        </div>
      )}

      <LoyaltySlider
        balance={state.loyalty.balance}
        maxRedeemable={state.loyalty.maxRedeemable}
        value={points}
        currency={state.cart.totals.currency}
        onChange={setPoints}
      />

      <div>
        <label htmlFor="order-notes" className="mb-1 block text-sm font-medium">
          {t('notes')}
        </label>
        <Textarea
          id="order-notes"
          rows={2}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
          maxLength={500}
        />
      </div>

      <Button type="button" onClick={onContinue} disabled={pending || method === null}>
        {pending ? tc('saving') : t('submit')}
      </Button>
    </div>
  );
}

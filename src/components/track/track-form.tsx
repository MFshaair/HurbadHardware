'use client';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { CountryCode } from '@prisma/client';
// Imported from the `actions` module directly, not the `@/features/orders` barrel: that barrel
// also re-exports service.ts/queries.ts, which pull in next/headers via the cart feature, and
// webpack's RSC client-boundary check evaluates the whole barrel for a 'use client' importer —
// only a file whose own top carries 'use server' gets the server-reference-stub treatment.
import { trackOrderPublic } from '@/features/orders/actions';
import type { OrderTrackingDTO } from '@/features/orders/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/forms/phone-input';
import { TrackResult } from './track-result';

export function TrackForm({
  defaultOrderNumber,
  country,
}: {
  defaultOrderNumber: string;
  country: CountryCode;
}) {
  const t = useTranslations('track');
  const tErrors = useTranslations('errors');
  const [orderNumber, setOrderNumber] = useState(defaultOrderNumber);
  const [phone, setPhone] = useState<{ e164: string | null; valid: boolean }>({ e164: null, valid: false });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderTrackingDTO | null>(null);
  const [pending, startTransition] = useTransition();

  const canSubmit = orderNumber.trim() !== '' && phone.valid && phone.e164 !== null;

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!canSubmit || phone.e164 === null) return;
    setError(null);
    startTransition(async () => {
      const res = await trackOrderPublic({ orderNumber: orderNumber.trim(), phone: phone.e164 });
      if (res.ok) setResult(res.data);
      else {
        setResult(null);
        setError(tErrors(res.error.code));
      }
    });
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={submit}
        className="space-y-4 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark"
        noValidate
      >
        <div className="space-y-1.5">
          <label htmlFor="track-order-number" className="text-sm font-medium">
            {t('orderNumber')}
          </label>
          <Input
            id="track-order-number"
            name="orderNumber"
            value={orderNumber}
            onChange={(e) => {
              setOrderNumber(e.target.value);
            }}
            placeholder="HH-260910-ABCDE"
            autoComplete="off"
            required
            className="font-mono"
          />
        </div>
        <PhoneInput label={t('phone')} defaultCountry={country} onChange={setPhone} name="phone" />
        {error !== null ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={!canSubmit || pending} className="w-full sm:w-auto">
          {pending ? t('tracking') : t('submit')}
        </Button>
      </form>
      {result ? <TrackResult tracking={result} /> : null}
    </div>
  );
}

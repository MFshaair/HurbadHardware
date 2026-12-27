'use client';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { applyCoupon, removeCoupon } from '@/features/cart/actions';
import type { CartDTO } from '@/features/cart';

export function CouponForm({
  couponCode,
  onChange,
}: {
  couponCode: string | null;
  onChange: (dto: CartDTO) => void;
}) {
  const t = useTranslations('coupon');
  const tErrors = useTranslations('errors');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const normalised = code.trim().toUpperCase();
    if (normalised.length === 0 || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await applyCoupon({ code: normalised });
      if (result.ok) {
        setCode('');
        onChange(result.data);
      } else {
        setError(tErrors(result.error.code));
      }
    });
  }

  function clear(): void {
    startTransition(async () => {
      const result = await removeCoupon({});
      if (result.ok) onChange(result.data);
    });
  }

  if (couponCode !== null) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-hairline p-3 dark:border-hairline-dark">
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{couponCode}</Badge>
          <span className="text-sm text-ink-2 dark:text-on-dark-2">{t('applied', { code: couponCode })}</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('remove')}
          disabled={pending}
          onClick={clear}
        >
          <X className="size-4" aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="coupon-code" className="text-sm font-medium text-ink dark:text-on-dark">
        {t('label')}
      </label>
      <div className="flex gap-2">
        <Input
          id="coupon-code"
          name="code"
          value={code}
          autoComplete="off"
          placeholder={t('placeholder')}
          aria-describedby={error ? 'coupon-error' : undefined}
          aria-invalid={error !== null}
          onChange={(e) => {
            setCode(e.target.value);
          }}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('applying') : t('apply')}
        </Button>
      </div>
      {error !== null && (
        <p id="coupon-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

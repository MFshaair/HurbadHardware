'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CurrencyCode } from '@prisma/client';
import { Slider } from '@/components/ui/slider';
import { formatMoney } from '@/lib/money';

/** 100 points = USD 1, so 1 point = 1 USD cent (03 §6 Setting loyalty.redeemPointsPerUsd). */
export function LoyaltySlider({
  balance,
  maxRedeemable,
  value,
  currency,
  onChange,
}: {
  balance: number;
  maxRedeemable: number;
  value: number;
  currency: CurrencyCode;
  onChange: (points: number) => void;
}) {
  const t = useTranslations('checkout.payment');
  const format = useFormatter();
  const locale = useLocale() as 'en' | 'so';
  const max = Math.min(balance, maxRedeemable);

  if (max <= 0) return <p className="text-sm text-muted-foreground">{t('loyaltyNone')}</p>;

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="font-medium">{t('loyaltyTitle')}</p>
      <p className="text-sm text-muted-foreground">
        {t('loyaltyBalance', { points: format.number(balance) })}
      </p>
      <Slider
        aria-label={t('loyaltyTitle')}
        min={0}
        max={max}
        step={100}
        value={[value]}
        onValueChange={([v]) => {
          onChange(v ?? 0);
        }}
      />
      <p className="text-sm">
        {t('loyaltyUse', {
          points: format.number(value),
          amount: formatMoney({ amount: value, currency }, locale),
        })}
      </p>
      <p className="text-xs text-muted-foreground">{t('loyaltyMax', { points: format.number(max) })}</p>
    </div>
  );
}

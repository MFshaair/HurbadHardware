'use client';

import type { CurrencyCode } from '@prisma/client';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useTransition } from 'react';
import { setCartCurrency } from '@/features/cart/actions';
import { setCartSummary } from '@/components/cart/cart-store';
import { CURRENCY_CODES, CURRENCY_META } from '@/lib/money';

export function CurrencySwitcher({ current }: { current: CurrencyCode }) {
  const t = useTranslations('common');
  const errors = useTranslations('errors');
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">{t('currency')}</span>
      <select
        aria-label={t('currency')}
        className="h-11 rounded-full border border-border bg-card px-2 text-sm"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const currency = e.target.value as CurrencyCode;
          startTransition(async () => {
            const result = await setCartCurrency({ currency });
            if (!result.ok) {
              toast.error(errors(result.error.code));
              return;
            }
            setCartSummary({ itemCount: result.data.itemCount, total: result.data.totals.total });
            // The action wrote the hh_currency cookie; refresh so every server-rendered price re-converts.
            router.refresh();
          });
        }}
      >
        {CURRENCY_CODES.map((code) => (
          <option key={code} value={code}>
            {`${code} (${CURRENCY_META[code].symbol})`}
          </option>
        ))}
      </select>
    </label>
  );
}

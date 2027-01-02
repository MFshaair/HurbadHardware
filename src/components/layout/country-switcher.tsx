'use client';

import type { CountryCode } from '@prisma/client';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useState, useTransition } from 'react';
// Imported directly from the `actions` module, not the `@/features/users` barrel: that barrel
// also re-exports service.ts (Phase 4's account-deletion service), which pulls in Node builtins
// (crypto, twilio) via the notifications dispatch chain — fine for a server bundle, but it makes
// webpack's client-boundary check fail for any 'use client' importer of the whole barrel. Only a
// file whose own top carries 'use server' gets the server-reference-stub treatment.
import { setCountryPreference } from '@/features/users/actions';
import { COUNTRIES } from '@/lib/geo';

/**
 * The "also switch currency?" confirmation dialog (and the Radix `Dialog` primitive it needs) is
 * only ever rendered after a visitor actually changes their country — a rare interaction — so it
 * is split into its own lazily-fetched chunk (Task 19/24, 01-product-spec.md §6's 180 kB budget)
 * rather than loading unconditionally for every visitor alongside the always-visible native
 * `<select>` below.
 */
const CountrySwitchConfirmDialog = dynamic(() =>
  import('./country-switch-confirm-dialog').then((m) => m.CountrySwitchConfirmDialog),
);

export function CountrySwitcher({ current }: { current: CountryCode }) {
  const t = useTranslations('common');
  const errors = useTranslations('errors');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pendingCountry, setPendingCountry] = useState<CountryCode | null>(null);

  const apply = (country: CountryCode, alsoSwitchCurrency: boolean) => {
    startTransition(async () => {
      const result = await setCountryPreference({ country, alsoSwitchCurrency });
      if (!result.ok) {
        toast.error(errors(result.error.code));
        return;
      }
      router.refresh();
    });
    setPendingCountry(null);
  };

  return (
    <>
      <label className="inline-flex items-center gap-1 text-sm">
        <span className="sr-only">{t('country')}</span>
        <select
          aria-label={t('country')}
          className="h-11 rounded-full border border-border bg-card px-2 text-sm"
          value={current}
          disabled={pending}
          onChange={(e) => {
            const country = e.target.value as CountryCode;
            if (country === current) return;
            setPendingCountry(country);
          }}
        >
          {COUNTRIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      {pendingCountry === null ? null : (
        <CountrySwitchConfirmDialog
          pendingCountry={pendingCountry}
          onClose={() => {
            setPendingCountry(null);
          }}
          onApply={(alsoSwitchCurrency) => {
            apply(pendingCountry, alsoSwitchCurrency);
          }}
        />
      )}
    </>
  );
}

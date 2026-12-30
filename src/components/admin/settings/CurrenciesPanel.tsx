'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { adminRefreshRatesNow, adminUpdateExchangeRate } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

export function CurrenciesPanel({ rates }: { rates: AdminSettingsDTO['rates'] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Record<string, { rate: string; override: boolean }>>(
    Object.fromEntries(rates.map((r) => [r.currency, { rate: r.rate, override: r.isOverridden }])),
  );
  const [pending, startTransition] = useTransition();

  const save = (currency: string) => {
    startTransition(async () => {
      const d = draft[currency];
      if (!d) return;
      const res = await adminUpdateExchangeRate({
        currency: currency as never,
        rate: d.rate,
        override: d.override,
      });
      if (res.ok) {
        toast.success(`${currency} rate saved`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const refresh = () => {
    startTransition(async () => {
      const res = await adminRefreshRatesNow({});
      if (res.ok) toast.success('Rate refresh queued — overridden currencies are skipped');
      else toast.error(res.error.message);
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2 dark:text-on-dark-2">
        Rates are 1 USD → currency and already include the 3% FX buffer applied on fetch. Overridden rows are
        skipped by the nightly job.
      </p>
      <table className="w-full text-sm">
        <thead className="text-left text-ink-2 dark:text-on-dark-2">
          <tr>
            <th className="py-2">Currency</th>
            <th>Rate</th>
            <th>Source</th>
            <th>Override</th>
            <th>Fetched</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rates.map((r) => (
            <tr key={r.currency} className="border-t border-hairline dark:border-hairline-dark">
              <td className="py-2 font-medium">{r.currency}</td>
              <td>
                <Input
                  className="w-40 font-mono"
                  aria-label={`Rate for ${r.currency}`}
                  value={draft[r.currency]?.rate ?? r.rate}
                  onChange={(e) => {
                    setDraft((p) => ({
                      ...p,
                      [r.currency]: {
                        rate: e.target.value,
                        override: p[r.currency]?.override ?? r.isOverridden,
                      },
                    }));
                  }}
                />
              </td>
              <td className="text-ink-2 dark:text-on-dark-2">{r.source}</td>
              <td>
                <Switch
                  aria-label={`Override ${r.currency}`}
                  checked={draft[r.currency]?.override ?? r.isOverridden}
                  onCheckedChange={(v) => {
                    setDraft((p) => ({
                      ...p,
                      [r.currency]: { rate: p[r.currency]?.rate ?? r.rate, override: v },
                    }));
                  }}
                />
              </td>
              <td className="text-xs text-ink-2 dark:text-on-dark-2">
                {new Date(r.fetchedAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
              </td>
              <td>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    save(r.currency);
                  }}
                >
                  Save
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button onClick={refresh} disabled={pending}>
        Refresh now
      </Button>
    </div>
  );
}

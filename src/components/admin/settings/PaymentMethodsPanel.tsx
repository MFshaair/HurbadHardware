'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { adminUpdatePaymentMethodConfig } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

const COUNTRIES = ['SO', 'KE', 'ET', 'DJ', 'UG'] as const;
const CURRENCIES = ['USD', 'SOS', 'KES', 'ETB', 'DJF', 'UGX'] as const;

type Method = AdminSettingsDTO['paymentMethods'][number];

function MethodForm({ initial }: { initial: Method }) {
  const router = useRouter();
  const [m, setM] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Method>(k: K, v: Method[K]) => {
    setM((p) => ({ ...p, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpdatePaymentMethodConfig({
        method: m.method,
        enabled: m.enabled,
        countries: m.countries,
        currencies: m.currencies,
        displayNameEn: m.displayNameEn,
        displayNameSo: m.displayNameSo,
        instructionsEn: m.instructionsEn,
        instructionsSo: m.instructionsSo,
        position: m.position,
        minUsdCents: m.minUsdCents,
        maxUsdCents: m.maxUsdCents,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(`${m.method} saved`);
      router.refresh();
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{m.method}</h3>
        <label className="flex items-center gap-2">
          <Switch
            checked={m.enabled}
            onCheckedChange={(v) => {
              set('enabled', v);
            }}
            aria-label={`Enable ${m.method}`}
          />
          <span className="text-sm">Enabled</span>
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm">Display name (EN)</span>
          <Input
            value={m.displayNameEn}
            onChange={(e) => {
              set('displayNameEn', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Display name (SO)</span>
          <Input
            value={m.displayNameSo}
            onChange={(e) => {
              set('displayNameSo', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Instructions (EN)</span>
          <Textarea
            value={m.instructionsEn ?? ''}
            onChange={(e) => {
              set('instructionsEn', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Instructions (SO)</span>
          <Textarea
            value={m.instructionsSo ?? ''}
            onChange={(e) => {
              set('instructionsSo', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Position</span>
          <Input
            type="number"
            min={0}
            value={m.position}
            onChange={(e) => {
              set('position', Number(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Min (USD cents)</span>
          <Input
            type="number"
            min={0}
            value={m.minUsdCents ?? ''}
            onChange={(e) => {
              set('minUsdCents', e.target.value ? Number(e.target.value) : null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Max (USD cents)</span>
          <Input
            type="number"
            min={0}
            value={m.maxUsdCents ?? ''}
            onChange={(e) => {
              set('maxUsdCents', e.target.value ? Number(e.target.value) : null);
            }}
          />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <span className="text-sm">Countries</span>
          <div className="flex flex-wrap gap-3">
            {COUNTRIES.map((c) => (
              <label key={c} className="flex items-center gap-1 text-sm">
                <Checkbox
                  checked={m.countries.includes(c)}
                  aria-label={c}
                  onCheckedChange={(v) => {
                    set('countries', v ? [...m.countries, c] : m.countries.filter((x) => x !== c));
                  }}
                />
                {c}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-sm">Currencies</span>
          <div className="flex flex-wrap gap-3">
            {CURRENCIES.map((c) => (
              <label key={c} className="flex items-center gap-1 text-sm">
                <Checkbox
                  checked={m.currencies.includes(c)}
                  aria-label={c}
                  onCheckedChange={(v) => {
                    set('currencies', v ? [...m.currencies, c] : m.currencies.filter((x) => x !== c));
                  }}
                />
                {c}
              </label>
            ))}
          </div>
        </div>
      </div>
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save'}
      </Button>
    </div>
  );
}

export function PaymentMethodsPanel({ methods }: { methods: Method[] }) {
  return (
    <div className="space-y-4">
      {methods.map((m) => (
        <MethodForm key={m.method} initial={m} />
      ))}
    </div>
  );
}

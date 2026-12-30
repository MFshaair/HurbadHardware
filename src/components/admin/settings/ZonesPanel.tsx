'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminUpsertDeliveryZone } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

const COUNTRIES = ['SO', 'KE', 'ET', 'DJ', 'UG'] as const;

type Zone = AdminSettingsDTO['zones'][number];
interface ZoneDraft {
  id?: string;
  country: (typeof COUNTRIES)[number];
  city: string;
  nameEn: string;
  nameSo: string;
  feeUsdCents: number;
  freeShippingThresholdUsdCents: number | null;
  codEnabled: boolean;
  etaMinDays: number;
  etaMaxDays: number;
  isActive: boolean;
}

const EMPTY: ZoneDraft = {
  country: 'SO',
  city: '',
  nameEn: '',
  nameSo: '',
  feeUsdCents: 0,
  freeShippingThresholdUsdCents: null,
  codEnabled: true,
  etaMinDays: 1,
  etaMaxDays: 3,
  isActive: true,
};

function ZoneForm({ initial, onSaved }: { initial: ZoneDraft; onSaved?: () => void }) {
  const router = useRouter();
  const [z, setZ] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ZoneDraft>(k: K, v: ZoneDraft[K]) => {
    setZ((p) => ({ ...p, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertDeliveryZone({ ...(z.id ? { id: z.id } : {}), ...z });
      if (!res.ok) {
        setErrors(res.error.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      toast.success('Zone saved');
      onSaved?.();
      router.refresh();
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="space-y-1">
          <span className="text-sm">Country</span>
          <Select
            value={z.country}
            onValueChange={(v) => {
              set('country', v as ZoneDraft['country']);
            }}
          >
            <SelectTrigger aria-label="Country">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="space-y-1">
          <span className="text-sm">City</span>
          <Input
            value={z.city}
            onChange={(e) => {
              set('city', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Name (EN)</span>
          <Input
            value={z.nameEn}
            onChange={(e) => {
              set('nameEn', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Name (SO)</span>
          <Input
            value={z.nameSo}
            onChange={(e) => {
              set('nameSo', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Fee (USD cents)</span>
          <Input
            type="number"
            min={0}
            value={z.feeUsdCents}
            onChange={(e) => {
              set('feeUsdCents', Number(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Free shipping threshold (USD cents)</span>
          <Input
            type="number"
            min={0}
            value={z.freeShippingThresholdUsdCents ?? ''}
            onChange={(e) => {
              set('freeShippingThresholdUsdCents', e.target.value ? Number(e.target.value) : null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">ETA min days</span>
          <Input
            type="number"
            min={0}
            value={z.etaMinDays}
            onChange={(e) => {
              set('etaMinDays', Number(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">ETA max days</span>
          <Input
            type="number"
            min={0}
            value={z.etaMaxDays}
            onChange={(e) => {
              set('etaMaxDays', Number(e.target.value));
            }}
          />
          {errors.etaMaxDays && <span className="text-xs text-danger">{errors.etaMaxDays.join(', ')}</span>}
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={z.codEnabled}
            onCheckedChange={(v) => {
              set('codEnabled', v);
            }}
            aria-label="COD enabled"
          />
          <span className="text-sm">COD enabled</span>
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={z.isActive}
            onCheckedChange={(v) => {
              set('isActive', v);
            }}
            aria-label="Active"
          />
          <span className="text-sm">Active</span>
        </label>
      </div>
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save zone'}
      </Button>
    </div>
  );
}

export function ZonesPanel({ zones }: { zones: Zone[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <Button
        onClick={() => {
          setAdding((v) => !v);
        }}
      >
        {adding ? 'Cancel' : 'New zone'}
      </Button>
      {adding && (
        <ZoneForm
          initial={EMPTY}
          onSaved={() => {
            setAdding(false);
          }}
        />
      )}
      {zones.map((z) => (
        <ZoneForm key={z.id} initial={z} />
      ))}
    </div>
  );
}

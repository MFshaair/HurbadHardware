'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminUpsertWarehouse } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

const COUNTRIES = ['SO', 'KE', 'ET', 'DJ', 'UG'] as const;

type Warehouse = AdminSettingsDTO['warehouses'][number];
interface WarehouseDraft {
  id?: string;
  code: string;
  name: string;
  country: (typeof COUNTRIES)[number];
  city: string;
  isActive: boolean;
  isPickupLocation: boolean;
  pickupAddress: string | null;
  pickupHours: string | null;
}

const EMPTY: WarehouseDraft = {
  code: '',
  name: '',
  country: 'SO',
  city: '',
  isActive: true,
  isPickupLocation: false,
  pickupAddress: null,
  pickupHours: null,
};

function WarehouseForm({ initial, onSaved }: { initial: WarehouseDraft; onSaved?: () => void }) {
  const router = useRouter();
  const [w, setW] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof WarehouseDraft>(k: K, v: WarehouseDraft[K]) => {
    setW((p) => ({ ...p, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertWarehouse({ ...(w.id ? { id: w.id } : {}), ...w });
      if (!res.ok) {
        setErrors(res.error.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      toast.success('Warehouse saved');
      onSaved?.();
      router.refresh();
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="grid gap-3 md:grid-cols-4">
        <label className="space-y-1">
          <span className="text-sm">Code</span>
          <Input
            value={w.code}
            onChange={(e) => {
              set('code', e.target.value.toUpperCase());
            }}
          />
          {errors.code && <span className="text-xs text-danger">{errors.code.join(', ')}</span>}
        </label>
        <label className="space-y-1">
          <span className="text-sm">Name</span>
          <Input
            value={w.name}
            onChange={(e) => {
              set('name', e.target.value);
            }}
          />
        </label>
        <div className="space-y-1">
          <span className="text-sm">Country</span>
          <Select
            value={w.country}
            onValueChange={(v) => {
              set('country', v as WarehouseDraft['country']);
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
            value={w.city}
            onChange={(e) => {
              set('city', e.target.value);
            }}
          />
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={w.isActive}
            onCheckedChange={(v) => {
              set('isActive', v);
            }}
            aria-label="Active"
          />
          <span className="text-sm">Active</span>
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={w.isPickupLocation}
            onCheckedChange={(v) => {
              set('isPickupLocation', v);
            }}
            aria-label="Pickup location"
          />
          <span className="text-sm">Pickup location</span>
        </label>
      </div>
      {w.isPickupLocation && (
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm">Pickup address</span>
            <Textarea
              value={w.pickupAddress ?? ''}
              onChange={(e) => {
                set('pickupAddress', e.target.value || null);
              }}
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Pickup hours</span>
            <Input
              value={w.pickupHours ?? ''}
              placeholder="Sat–Thu 9–19"
              onChange={(e) => {
                set('pickupHours', e.target.value || null);
              }}
            />
          </label>
        </div>
      )}
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save warehouse'}
      </Button>
    </div>
  );
}

export function WarehousesPanel({ warehouses }: { warehouses: Warehouse[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <Button
        onClick={() => {
          setAdding((v) => !v);
        }}
      >
        {adding ? 'Cancel' : 'New warehouse'}
      </Button>
      {adding && (
        <WarehouseForm
          initial={EMPTY}
          onSaved={() => {
            setAdding(false);
          }}
        />
      )}
      {warehouses.map((w) => (
        <WarehouseForm key={w.id} initial={w} />
      ))}
    </div>
  );
}

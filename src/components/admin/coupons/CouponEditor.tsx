'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UnsavedChangesGuard } from '@/components/admin/forms/UnsavedChangesGuard';
import { adminUpsertCoupon } from '@/features/coupons/admin-actions';

export interface CouponDraft {
  id?: string;
  code: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  valueBps: number | null;
  valueUsdCents: number | null;
  maxDiscountUsdCents: number | null;
  minSubtotalUsdCents: number;
  firstOrderOnly: boolean;
  perUserLimit: number | null;
  globalLimit: number | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  categoryIds: string[];
  brandIds: string[];
  productIds: string[];
}

function toLocalInput(iso: string | null): string {
  return iso ? iso.slice(0, 16) : '';
}
function toIso(local: string): string | null {
  return local ? new Date(local).toISOString() : null;
}

function fieldErrorsOf(error: {
  fieldErrors?: Record<string, string[]>;
  meta?: unknown;
}): Record<string, string[]> {
  return (
    error.fieldErrors ??
    (error.meta as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors ??
    {}
  );
}

function MultiPicker({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm">{label}</legend>
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-hairline p-2 dark:border-hairline-dark">
        {options.map((o) => (
          <label key={o.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={selected.includes(o.id)}
              aria-label={o.label}
              onCheckedChange={(c) => {
                onChange(c ? [...selected, o.id] : selected.filter((x) => x !== o.id));
              }}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CouponEditor({
  initial,
  categories,
  brands,
  products,
}: {
  initial: CouponDraft;
  categories: { id: string; label: string }[];
  brands: { id: string; label: string }[];
  products: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [c, setC] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof CouponDraft>(k: K, v: CouponDraft[K]) => {
    setC((p) => ({ ...p, [k]: v }));
    setDirty(true);
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertCoupon({ ...(c.id ? { id: c.id } : {}), ...c });
      if (!res.ok) {
        setErrors(fieldErrorsOf(res.error));
        toast.error(res.error.message);
        return;
      }
      setDirty(false);
      toast.success(`Coupon ${res.data.code} saved`);
      if (c.id) router.refresh();
      else router.push(`/admin/coupons/${res.data.id}`);
    });
  };

  const Err = ({ name }: { name: string }) =>
    errors[name]?.length ? <p className="text-xs text-danger">{errors[name].join(', ')}</p> : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="max-w-3xl space-y-4"
    >
      <UnsavedChangesGuard dirty={dirty} />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm">Code</span>
          <Input
            value={c.code}
            onChange={(e) => {
              set('code', e.target.value.toUpperCase());
            }}
          />
          <Err name="code" />
        </label>
        <div className="space-y-1">
          <span className="text-sm">Type</span>
          <Select
            value={c.type}
            onValueChange={(v) => {
              set('type', v as CouponDraft['type']);
            }}
          >
            <SelectTrigger aria-label="Coupon type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PERCENT">Percent</SelectItem>
              <SelectItem value="FIXED">Fixed amount</SelectItem>
              <SelectItem value="FREE_SHIPPING">Free shipping</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {c.type === 'PERCENT' && (
          <>
            <label className="space-y-1">
              <span className="text-sm">Percent (basis points — 1000 = 10%)</span>
              <Input
                type="number"
                min={1}
                max={10000}
                value={c.valueBps ?? ''}
                onChange={(e) => {
                  set('valueBps', e.target.value ? Number(e.target.value) : null);
                }}
              />
              <Err name="valueBps" />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Maximum discount (USD cents)</span>
              <Input
                type="number"
                min={1}
                value={c.maxDiscountUsdCents ?? ''}
                onChange={(e) => {
                  set('maxDiscountUsdCents', e.target.value ? Number(e.target.value) : null);
                }}
              />
            </label>
          </>
        )}
        {c.type === 'FIXED' && (
          <label className="space-y-1">
            <span className="text-sm">Amount (USD cents)</span>
            <Input
              type="number"
              min={1}
              value={c.valueUsdCents ?? ''}
              onChange={(e) => {
                set('valueUsdCents', e.target.value ? Number(e.target.value) : null);
              }}
            />
            <Err name="valueUsdCents" />
          </label>
        )}
        <label className="space-y-1">
          <span className="text-sm">Minimum subtotal (USD cents)</span>
          <Input
            type="number"
            min={0}
            value={c.minSubtotalUsdCents}
            onChange={(e) => {
              set('minSubtotalUsdCents', Number(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Per-user limit (blank = unlimited)</span>
          <Input
            type="number"
            min={1}
            value={c.perUserLimit ?? ''}
            onChange={(e) => {
              set('perUserLimit', e.target.value ? Number(e.target.value) : null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Global limit (blank = unlimited)</span>
          <Input
            type="number"
            min={1}
            value={c.globalLimit ?? ''}
            onChange={(e) => {
              set('globalLimit', e.target.value ? Number(e.target.value) : null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Starts at</span>
          <Input
            type="datetime-local"
            value={toLocalInput(c.startsAt)}
            onChange={(e) => {
              set('startsAt', toIso(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Ends at</span>
          <Input
            type="datetime-local"
            value={toLocalInput(c.endsAt)}
            onChange={(e) => {
              set('endsAt', toIso(e.target.value));
            }}
          />
          <Err name="endsAt" />
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={c.firstOrderOnly}
            onCheckedChange={(v) => {
              set('firstOrderOnly', v);
            }}
            aria-label="First order only"
          />
          <span className="text-sm">First order only</span>
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={c.isActive}
            onCheckedChange={(v) => {
              set('isActive', v);
            }}
            aria-label="Active"
          />
          <span className="text-sm">Active</span>
        </label>
      </div>

      <p className="text-sm text-ink-2 dark:text-on-dark-2">
        Leave all three lists empty to apply the coupon to the entire catalog.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <MultiPicker
          label="Categories"
          options={categories}
          selected={c.categoryIds}
          onChange={(v) => {
            set('categoryIds', v);
          }}
        />
        <MultiPicker
          label="Brands"
          options={brands}
          selected={c.brandIds}
          onChange={(v) => {
            set('brandIds', v);
          }}
        />
        <MultiPicker
          label="Products"
          options={products}
          selected={c.productIds}
          onChange={(v) => {
            set('productIds', v);
          }}
        />
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save coupon'}
      </Button>
    </form>
  );
}

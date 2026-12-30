'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UnsavedChangesGuard } from '@/components/admin/forms/UnsavedChangesGuard';
import { adminUpsertPromotion } from '@/features/pricing/promotions-admin-actions';

export interface PromotionDraft {
  id?: string;
  name: string;
  productId: string | null;
  variantId: string | null;
  promotionPriceUsdCents: number;
  startsAt: string;
  endsAt: string;
  badgeText: string | null;
}

function toLocal(iso: string): string {
  return iso.slice(0, 16);
}
function toIso(local: string): string {
  return new Date(local).toISOString();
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

export function PromotionEditor({
  initial,
  products,
  variants,
}: {
  initial: PromotionDraft;
  products: { id: string; label: string }[];
  variants: { id: string; productId: string; label: string }[];
}) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof PromotionDraft>(k: K, v: PromotionDraft[K]) => {
    setP((s) => ({ ...s, [k]: v }));
    setDirty(true);
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertPromotion({ ...(p.id ? { id: p.id } : {}), ...p });
      if (!res.ok) {
        setErrors(fieldErrorsOf(res.error));
        toast.error(res.error.message);
        return;
      }
      setDirty(false);
      toast.success('Promotion saved');
      if (p.id) router.refresh();
      else router.push(`/admin/promotions/${res.data.id}`);
    });
  };

  const scopedVariants = variants.filter((v) => !p.productId || v.productId === p.productId);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="max-w-2xl space-y-4"
    >
      <UnsavedChangesGuard dirty={dirty} />
      <label className="block space-y-1">
        <span className="text-sm">Name</span>
        <Input
          value={p.name}
          onChange={(e) => {
            set('name', e.target.value);
          }}
        />
      </label>
      <div className="space-y-1">
        <span className="text-sm">Product (applies to all of its variants)</span>
        <Select
          value={p.productId ?? '__none'}
          onValueChange={(v) => {
            set('productId', v === '__none' ? null : v);
            set('variantId', null);
          }}
        >
          <SelectTrigger aria-label="Product">
            <SelectValue placeholder="Choose a product" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">No product</SelectItem>
            {products.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.productId && <p className="text-xs text-danger">{errors.productId.join(', ')}</p>}
      </div>
      <div className="space-y-1">
        <span className="text-sm">…or a single variant</span>
        <Select
          value={p.variantId ?? '__none'}
          onValueChange={(v) => {
            set('variantId', v === '__none' ? null : v);
            if (v !== '__none') set('productId', null);
          }}
        >
          <SelectTrigger aria-label="Variant">
            <SelectValue placeholder="Choose a variant" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">No variant</SelectItem>
            {scopedVariants.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <label className="block space-y-1">
        <span className="text-sm">Promotion price (USD cents)</span>
        <Input
          type="number"
          min={1}
          value={p.promotionPriceUsdCents}
          onChange={(e) => {
            set('promotionPriceUsdCents', Number(e.target.value));
          }}
        />
        {errors.promotionPriceUsdCents && (
          <p className="text-xs text-danger">{errors.promotionPriceUsdCents.join(', ')}</p>
        )}
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm">Starts at</span>
          <Input
            type="datetime-local"
            value={toLocal(p.startsAt)}
            onChange={(e) => {
              set('startsAt', toIso(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Ends at</span>
          <Input
            type="datetime-local"
            value={toLocal(p.endsAt)}
            onChange={(e) => {
              set('endsAt', toIso(e.target.value));
            }}
          />
          {errors.endsAt && <p className="text-xs text-danger">{errors.endsAt.join(', ')}</p>}
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-sm">Badge text (shown on the storefront)</span>
        <Input
          value={p.badgeText ?? ''}
          placeholder="Flash Sale"
          onChange={(e) => {
            set('badgeText', e.target.value || null);
          }}
        />
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save promotion'}
      </Button>
    </form>
  );
}

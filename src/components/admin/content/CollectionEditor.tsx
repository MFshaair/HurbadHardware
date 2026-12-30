'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { adminUpsertCollection } from '@/features/content/admin-actions';
import { slugify } from '@/lib/utils';

export interface CollectionDraft {
  id?: string;
  slug: string;
  titleEn: string;
  titleSo: string;
  position: number;
  isActive: boolean;
  productIds: string[];
}

export function CollectionEditor({
  initial,
  productOptions,
  onSaved,
}: {
  initial: CollectionDraft;
  productOptions: { id: string; label: string }[];
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [c, setC] = useState(initial);
  const [filter, setFilter] = useState('');
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof CollectionDraft>(k: K, v: CollectionDraft[K]) => {
    setC((p) => ({ ...p, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertCollection({ ...(c.id ? { id: c.id } : {}), ...c });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success('Collection saved');
      onSaved?.();
      router.refresh();
    });
  };

  const visible = productOptions.filter((p) => p.label.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="grid gap-3 md:grid-cols-4">
        <label className="space-y-1">
          <span className="text-sm">Slug</span>
          <Input
            value={c.slug}
            onChange={(e) => {
              set('slug', slugify(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Title (EN)</span>
          <Input
            value={c.titleEn}
            onChange={(e) => {
              set('titleEn', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Title (SO)</span>
          <Input
            value={c.titleSo}
            onChange={(e) => {
              set('titleSo', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Position</span>
          <Input
            type="number"
            min={0}
            value={c.position}
            onChange={(e) => {
              set('position', Number(e.target.value));
            }}
          />
        </label>
      </div>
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
      <div className="space-y-2">
        <span className="text-sm">Products (order follows the click order)</span>
        <Input
          placeholder="Filter products"
          aria-label="Filter products"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
          }}
        />
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-hairline p-2 dark:border-hairline-dark">
          {visible.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={c.productIds.includes(p.id)}
                aria-label={p.label}
                onCheckedChange={(v) => {
                  set('productIds', v ? [...c.productIds, p.id] : c.productIds.filter((x) => x !== p.id));
                }}
              />
              {p.label}
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-2 dark:text-on-dark-2">{c.productIds.length} selected</p>
      </div>
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save collection'}
      </Button>
    </div>
  );
}

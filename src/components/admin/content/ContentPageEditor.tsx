'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { MarkdownField } from '@/components/admin/products/MarkdownField';
import { adminUpsertContentPage } from '@/features/content/admin-actions';
import { slugify } from '@/lib/utils';

export interface ContentPageDraft {
  id?: string;
  slug: string;
  titleEn: string;
  titleSo: string;
  bodyEn: string;
  bodySo: string;
  isPublished: boolean;
}

export function ContentPageEditor({ initial, onSaved }: { initial: ContentPageDraft; onSaved?: () => void }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ContentPageDraft>(k: K, v: ContentPageDraft[K]) => {
    setP((s) => ({ ...s, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertContentPage({ ...(p.id ? { id: p.id } : {}), ...p });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(`Page /${res.data.slug} saved`);
      onSaved?.();
      router.refresh();
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-1">
          <span className="text-sm">Slug</span>
          <Input
            value={p.slug}
            onChange={(e) => {
              set('slug', slugify(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Title (EN)</span>
          <Input
            value={p.titleEn}
            onChange={(e) => {
              set('titleEn', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Title (SO)</span>
          <Input
            value={p.titleSo}
            onChange={(e) => {
              set('titleSo', e.target.value);
            }}
          />
        </label>
      </div>
      <MarkdownField
        label="Body (EN)"
        value={p.bodyEn}
        onChange={(v) => {
          set('bodyEn', v);
        }}
      />
      <MarkdownField
        label="Body (SO)"
        value={p.bodySo}
        onChange={(v) => {
          set('bodySo', v);
        }}
      />
      <label className="flex items-center gap-2">
        <Switch
          checked={p.isPublished}
          onCheckedChange={(v) => {
            set('isPublished', v);
          }}
          aria-label="Published"
        />
        <span className="text-sm">Published</span>
      </label>
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save page'}
      </Button>
    </div>
  );
}

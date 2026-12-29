'use client';

import { useState, useTransition } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { UnsavedChangesGuard } from '@/components/admin/forms/UnsavedChangesGuard';
import { adminUpsertBrand } from '@/features/catalog/admin-actions';
import { slugify } from '@/lib/utils';

export interface BrandDraft {
  id?: string;
  slug: string;
  name: string;
  logoKey: string | null;
  logoUrl: string | null;
  description: string | null;
  websiteUrl: string | null;
  isFeatured: boolean;
  isActive: boolean;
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

export function BrandEditor({ initial }: { initial: BrandDraft }) {
  const router = useRouter();
  const [b, setB] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof BrandDraft>(k: K, v: BrandDraft[K]) => {
    setB((p) => ({ ...p, [k]: v }));
    setDirty(true);
  };

  async function uploadLogo(file: File) {
    const sign = await fetch('/api/uploads/sign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'brand', contentType: file.type, sizeBytes: file.size }),
    });
    if (!sign.ok) {
      toast.error('Could not sign the upload');
      return;
    }
    const { url, key, publicUrl } = (await sign.json()) as { url: string; key: string; publicUrl: string };
    const put = await fetch(url, { method: 'PUT', body: file, headers: { 'content-type': file.type } });
    if (!put.ok) {
      toast.error('Upload failed');
      return;
    }
    setB((p) => ({ ...p, logoKey: key, logoUrl: publicUrl }));
    setDirty(true);
  }

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertBrand({
        ...(b.id ? { id: b.id } : {}),
        slug: b.slug,
        name: b.name,
        logoKey: b.logoKey,
        description: b.description,
        websiteUrl: b.websiteUrl,
        isFeatured: b.isFeatured,
        isActive: b.isActive,
      });
      if (!res.ok) {
        setErrors(fieldErrorsOf(res.error));
        toast.error(res.error.message);
        return;
      }
      setDirty(false);
      toast.success('Brand saved');
      if (b.id) router.refresh();
      else router.push(`/admin/brands/${res.data.id}`);
    });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="max-w-xl space-y-4"
    >
      <UnsavedChangesGuard dirty={dirty} />
      <label className="block space-y-1">
        <span className="text-sm">Name</span>
        <Input
          value={b.name}
          onChange={(e) => {
            set('name', e.target.value);
            if (!b.id) set('slug', slugify(e.target.value));
          }}
        />
        {errors.name && <span className="text-xs text-danger">{errors.name.join(', ')}</span>}
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Slug</span>
        <Input
          value={b.slug}
          onChange={(e) => {
            set('slug', slugify(e.target.value));
          }}
        />
        {errors.slug && <span className="text-xs text-danger">{errors.slug.join(', ')}</span>}
      </label>
      <div className="space-y-2">
        <span className="text-sm">Logo</span>
        {b.logoUrl && (
          <Image
            src={b.logoUrl}
            alt={`${b.name} logo`}
            width={120}
            height={60}
            className="rounded-md bg-soft object-contain dark:bg-night-3"
          />
        )}
        <input
          type="file"
          accept="image/png,image/webp,image/avif,image/jpeg"
          aria-label="Upload brand logo"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadLogo(f);
          }}
        />
      </div>
      <label className="block space-y-1">
        <span className="text-sm">Description</span>
        <Textarea
          rows={4}
          value={b.description ?? ''}
          onChange={(e) => {
            set('description', e.target.value || null);
          }}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Website URL</span>
        <Input
          type="url"
          value={b.websiteUrl ?? ''}
          onChange={(e) => {
            set('websiteUrl', e.target.value || null);
          }}
        />
        {errors.websiteUrl && <span className="text-xs text-danger">{errors.websiteUrl.join(', ')}</span>}
      </label>
      <label className="flex items-center gap-2">
        <Switch
          checked={b.isFeatured}
          onCheckedChange={(c) => {
            set('isFeatured', c);
          }}
          aria-label="Featured"
        />
        <span className="text-sm">Featured on the home page</span>
      </label>
      <label className="flex items-center gap-2">
        <Switch
          checked={b.isActive}
          onCheckedChange={(c) => {
            set('isActive', c);
          }}
          aria-label="Active"
        />
        <span className="text-sm">Active</span>
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save brand'}
      </Button>
    </form>
  );
}

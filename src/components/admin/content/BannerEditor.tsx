'use client';

import Image from 'next/image';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { adminUpsertBanner } from '@/features/content/admin-actions';

export interface BannerDraft {
  id?: string;
  titleEn: string;
  titleSo: string;
  subtitleEn: string | null;
  subtitleSo: string | null;
  ctaLabelEn: string | null;
  ctaLabelSo: string | null;
  ctaHref: string | null;
  imageKey: string;
  imageUrl: string | null;
  mobileImageKey: string | null;
  mobileImageUrl: string | null;
  position: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

function toLocal(iso: string | null): string {
  return iso ? iso.slice(0, 16) : '';
}
function toIso(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

export function BannerEditor({ initial, onSaved }: { initial: BannerDraft; onSaved?: () => void }) {
  const router = useRouter();
  const [b, setB] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof BannerDraft>(k: K, v: BannerDraft[K]) => {
    setB((p) => ({ ...p, [k]: v }));
  };

  async function upload(kind: 'desktop' | 'mobile', file: File) {
    const sign = await fetch('/api/uploads/sign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'banner', contentType: file.type, sizeBytes: file.size }),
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
    if (kind === 'desktop') setB((p) => ({ ...p, imageKey: key, imageUrl: publicUrl }));
    else setB((p) => ({ ...p, mobileImageKey: key, mobileImageUrl: publicUrl }));
  }

  const save = () => {
    startTransition(async () => {
      const res = await adminUpsertBanner({
        ...(b.id ? { id: b.id } : {}),
        titleEn: b.titleEn,
        titleSo: b.titleSo,
        subtitleEn: b.subtitleEn,
        subtitleSo: b.subtitleSo,
        ctaLabelEn: b.ctaLabelEn,
        ctaLabelSo: b.ctaLabelSo,
        ctaHref: b.ctaHref,
        imageKey: b.imageKey,
        mobileImageKey: b.mobileImageKey,
        position: b.position,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        isActive: b.isActive,
      });
      if (!res.ok) {
        setErrors(res.error.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      toast.success('Banner saved');
      onSaved?.();
      router.refresh();
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm">Title (EN)</span>
          <Input
            value={b.titleEn}
            onChange={(e) => {
              set('titleEn', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Title (SO)</span>
          <Input
            value={b.titleSo}
            onChange={(e) => {
              set('titleSo', e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Subtitle (EN)</span>
          <Input
            value={b.subtitleEn ?? ''}
            onChange={(e) => {
              set('subtitleEn', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Subtitle (SO)</span>
          <Input
            value={b.subtitleSo ?? ''}
            onChange={(e) => {
              set('subtitleSo', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">CTA label (EN)</span>
          <Input
            value={b.ctaLabelEn ?? ''}
            onChange={(e) => {
              set('ctaLabelEn', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">CTA label (SO)</span>
          <Input
            value={b.ctaLabelSo ?? ''}
            onChange={(e) => {
              set('ctaLabelSo', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1 md:col-span-2">
          <span className="text-sm">CTA link</span>
          <Input
            value={b.ctaHref ?? ''}
            placeholder="/en/c/computers/laptops"
            onChange={(e) => {
              set('ctaHref', e.target.value || null);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Starts at</span>
          <Input
            type="datetime-local"
            value={toLocal(b.startsAt)}
            onChange={(e) => {
              set('startsAt', toIso(e.target.value));
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">Ends at</span>
          <Input
            type="datetime-local"
            value={toLocal(b.endsAt)}
            onChange={(e) => {
              set('endsAt', toIso(e.target.value));
            }}
          />
          {errors.endsAt && <span className="text-xs text-danger">{errors.endsAt.join(', ')}</span>}
        </label>
        <label className="space-y-1">
          <span className="text-sm">Position</span>
          <Input
            type="number"
            min={0}
            value={b.position}
            onChange={(e) => {
              set('position', Number(e.target.value));
            }}
          />
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={b.isActive}
            onCheckedChange={(v) => {
              set('isActive', v);
            }}
            aria-label="Active"
          />
          <span className="text-sm">Active</span>
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <span className="text-sm">Desktop image (16:9)</span>
          {b.imageUrl && (
            <Image src={b.imageUrl} alt="" width={320} height={180} className="rounded-md object-cover" />
          )}
          <input
            type="file"
            accept="image/webp,image/avif,image/jpeg,image/png"
            aria-label="Upload desktop banner image"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload('desktop', f);
            }}
          />
          {errors.imageKey && <span className="text-xs text-danger">{errors.imageKey.join(', ')}</span>}
        </div>
        <div className="space-y-1">
          <span className="text-sm">Mobile image (4:5, optional)</span>
          {b.mobileImageUrl && (
            <Image
              src={b.mobileImageUrl}
              alt=""
              width={160}
              height={200}
              className="rounded-md object-cover"
            />
          )}
          <input
            type="file"
            accept="image/webp,image/avif,image/jpeg,image/png"
            aria-label="Upload mobile banner image"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload('mobile', f);
            }}
          />
        </div>
      </div>
      <Button onClick={save} disabled={pending || !b.imageKey}>
        {pending ? 'Saving…' : 'Save banner'}
      </Button>
    </div>
  );
}

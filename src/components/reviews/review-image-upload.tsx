'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

const MAX_IMAGES = 5;

export function ReviewImageUpload({
  productId,
  onChange,
}: {
  productId: string;
  onChange: (keys: string[]) => void;
}) {
  const t = useTranslations('reviews');
  const [items, setItems] = useState<{ key: string; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const signRes = await fetch('/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ purpose: 'review', contentType: file.type, sizeBytes: file.size, productId }),
      });
      if (!signRes.ok) throw new Error(String(signRes.status));
      const { url, key, publicUrl } = (await signRes.json()) as {
        url: string;
        key: string;
        publicUrl: string;
      };
      const put = await fetch(url, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
      if (!put.ok) throw new Error('upload failed');
      const next = [...items, { key, url: publicUrl }];
      setItems(next);
      onChange(next.map((i) => i.key));
    } catch {
      setError(t('uploadFailed'));
    } finally {
      setBusy(false);
    }
  }

  function remove(key: string): void {
    const next = items.filter((i) => i.key !== key);
    setItems(next);
    onChange(next.map((i) => i.key));
  }

  return (
    <div className="space-y-2">
      {items.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {items.map((i) => (
            <div
              key={i.key}
              className="relative h-20 w-20 overflow-hidden rounded-md border border-hairline dark:border-hairline-dark"
            >
              <Image src={i.url} alt="" fill sizes="80px" className="object-cover" />
              <button
                type="button"
                onClick={() => {
                  remove(i.key);
                }}
                aria-label={t('removeImage')}
                className="absolute end-0 top-0 bg-ink/60 px-1.5 text-xs text-on-dark"
              >
                {t('removeImageGlyph')}
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <label className="inline-flex">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="sr-only"
          disabled={busy || items.length >= MAX_IMAGES}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          asChild
          disabled={busy || items.length >= MAX_IMAGES}
        >
          <span>{busy ? t('uploading') : t('addPhoto')}</span>
        </Button>
      </label>
      {error !== null ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

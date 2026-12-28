'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { GripVertical, Trash2, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { adminCompleteUpload, adminDeleteMedia, adminReorderMedia } from '@/features/media/admin-actions';

export interface MediaItem {
  id: string;
  key: string;
  publicUrl: string;
  alt: string | null;
  position: number;
  variantId: string | null;
  blurDataUrl: string | null;
}

export function MediaUploader({
  productId,
  items,
  onItemsChange,
  variants,
}: {
  productId: string;
  items: MediaItem[];
  onItemsChange: (next: MediaItem[]) => void;
  variants: { id: string; label: string }[];
}) {
  const [busy, setBusy] = useState(false);
  const dragIndex = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function uploadOne(file: File): Promise<void> {
    const signRes = await fetch('/api/uploads/sign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ purpose: 'product', contentType: file.type, sizeBytes: file.size, productId }),
    });
    if (!signRes.ok)
      throw new Error(((await signRes.json()) as { error?: { code?: string } }).error?.code ?? 'INTERNAL');
    const { url, key } = (await signRes.json()) as { url: string; key: string };
    const put = await fetch(url, { method: 'PUT', body: file, headers: { 'content-type': file.type } });
    if (!put.ok) throw new Error('UPLOAD_FAILED');
    const done = await adminCompleteUpload({ productId, key, position: items.length, alt: '' });
    if (!done.ok) throw new Error(done.error.code);
    onItemsChange([
      ...items,
      {
        id: done.data.id,
        key: done.data.key,
        publicUrl: done.data.publicUrl,
        alt: '',
        position: items.length,
        variantId: null,
        blurDataUrl: done.data.blurDataUrl,
      },
    ]);
  }

  async function onFiles(files: FileList | null): Promise<void> {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) await uploadOne(file);
      toast.success(`${files.length} image(s) uploaded`);
    } catch (error) {
      toast.error(`Upload failed: ${(error as Error).message}`);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function persistOrder(next: MediaItem[]): Promise<void> {
    onItemsChange(next);
    const res = await adminReorderMedia({
      productId,
      order: next.map((m, i) => ({ id: m.id, position: i })),
    });
    if (!res.ok) toast.error('Could not save the new order');
  }

  async function remove(id: string, alt: string | null): Promise<void> {
    const label = alt === null || alt === '' ? id : alt;
    if (!window.confirm(`Delete the image "${label}"? This cannot be undone.`)) return;
    const res = await adminDeleteMedia({ mediaId: id });
    if (!res.ok) {
      toast.error(res.error.message);
      return;
    }
    onItemsChange(items.filter((m) => m.id !== id));
  }

  const patch = (id: string, next: Partial<MediaItem>) => {
    onItemsChange(items.map((m) => (m.id === id ? { ...m, ...next } : m)));
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          void onFiles(e.dataTransfer.files);
        }}
        className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-hairline bg-soft p-8 text-center dark:border-hairline-dark dark:bg-night-3"
      >
        <UploadCloud size={28} className="text-ink-3 dark:text-on-dark-3" aria-hidden />
        <p className="text-sm text-ink-2 dark:text-on-dark-2">Drag images here, or</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
          {busy ? 'Uploading…' : 'Choose files'}
        </Button>
        <p className="text-xs text-ink-3 dark:text-on-dark-3">JPEG, PNG, WebP or AVIF · max 8 MB each</p>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          hidden
          aria-label="Upload product images"
          onChange={(e) => void onFiles(e.target.files)}
        />
      </div>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {items.map((m, index) => (
          <li
            key={m.id}
            draggable
            onDragStart={() => {
              dragIndex.current = index;
            }}
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDrop={() => {
              const from = dragIndex.current;
              dragIndex.current = null;
              if (from === null || from === index) return;
              const next = [...items];
              const [moved] = next.splice(from, 1);
              if (moved) next.splice(index, 0, moved);
              void persistOrder(next.map((it, i) => ({ ...it, position: i })));
            }}
            className="space-y-2 rounded-lg border border-hairline bg-card p-2 dark:border-hairline-dark"
          >
            <div className="relative aspect-square overflow-hidden rounded-md bg-soft dark:bg-night-3">
              <Image
                src={m.publicUrl}
                alt={m.alt ?? ''}
                fill
                sizes="(max-width:768px) 50vw, 25vw"
                className="object-contain"
                {...(m.blurDataUrl ? { placeholder: 'blur' as const, blurDataURL: m.blurDataUrl } : {})}
              />
              <span className="absolute top-1 left-1 rounded bg-card/80 p-1">
                <GripVertical size={14} aria-hidden />
              </span>
            </div>
            <Input
              value={m.alt ?? ''}
              placeholder="Alt text"
              aria-label={`Alt text for image ${index + 1}`}
              onChange={(e) => {
                patch(m.id, { alt: e.target.value });
              }}
            />
            <select
              className="w-full rounded-md border border-hairline bg-cream px-2 py-1 text-sm dark:border-hairline-dark dark:bg-night-2"
              aria-label={`Variant for image ${index + 1}`}
              value={m.variantId ?? ''}
              onChange={(e) => {
                patch(m.id, { variantId: e.target.value || null });
              }}
            >
              <option value="">All variants</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="w-full text-danger"
              onClick={() => void remove(m.id, m.alt)}
            >
              <Trash2 size={14} aria-hidden /> Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

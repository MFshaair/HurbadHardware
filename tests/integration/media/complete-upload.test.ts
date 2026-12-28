import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { truncateAll } from '../truncate';
import { createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { completeUpload, deleteMedia, reorderMedia } from '@/features/media/service';

const png = readFileSync('tests/fixtures/images/sample-800x600.png');

describe('media/service', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('completeUpload probes dimensions, generates a blur placeholder and writes ProductMedia', async () => {
    const product = await createProduct({});
    const key = 'products/2026/09/abc123.png';
    await getStorage().put(key, png, 'image/png');
    const media = await completeUpload({ productId: product.id, key, alt: 'Front view', position: 0 });
    expect(media.width).toBe(800);
    expect(media.height).toBe(600);
    expect(media.blurDataUrl).toMatch(/^data:image\/(png|jpeg);base64,/);
    const row = await db.productMedia.findUniqueOrThrow({ where: { id: media.id } });
    expect(row.key).toBe(key);
    expect(row.alt).toBe('Front view');
    expect(row.blurDataUrl).toBe(media.blurDataUrl);
  });

  it('reorderMedia updates each row position in one transaction', async () => {
    const product = await createProduct({});
    const key1 = 'products/2026/09/a.png';
    const key2 = 'products/2026/09/b.png';
    await getStorage().put(key1, png, 'image/png');
    await getStorage().put(key2, png, 'image/png');
    const m1 = await completeUpload({ productId: product.id, key: key1, position: 0 });
    const m2 = await completeUpload({ productId: product.id, key: key2, position: 1 });
    await reorderMedia(product.id, [
      { id: m1.id, position: 1 },
      { id: m2.id, position: 0 },
    ]);
    expect((await db.productMedia.findUniqueOrThrow({ where: { id: m1.id } })).position).toBe(1);
    expect((await db.productMedia.findUniqueOrThrow({ where: { id: m2.id } })).position).toBe(0);
  });

  it('deleteMedia removes the row and the stored object', async () => {
    const product = await createProduct({});
    const key = 'products/2026/09/c.png';
    await getStorage().put(key, png, 'image/png');
    const media = await completeUpload({ productId: product.id, key, position: 0 });
    const deleted = await deleteMedia(media.id);
    expect(deleted).toEqual({ id: media.id, key, productId: product.id });
    expect(await db.productMedia.findUnique({ where: { id: media.id } })).toBeNull();
    await expect(getStorage().get(key)).rejects.toThrow();
  });

  it('deleteMedia throws NOT_FOUND for an unknown id', async () => {
    await expect(deleteMedia('nonexistent')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

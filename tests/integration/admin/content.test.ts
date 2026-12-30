import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import {
  adminUpsertBanner,
  adminUpsertCollection,
  adminUpsertContentPage,
} from '@/features/content/admin-actions';

describe('content admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('creates a scheduled banner with both locales and validates the window', async () => {
    const ok = await callAs('MANAGER', adminUpsertBanner, {
      titleEn: 'Back to school',
      titleSo: 'Ku noqo dugsiga',
      subtitleEn: 'Laptops from $299',
      subtitleSo: 'Laptops laga bilaabo $299',
      ctaLabelEn: 'Shop laptops',
      ctaLabelSo: 'Iibso laptops',
      ctaHref: '/en/c/computers/laptops',
      imageKey: 'banners/2026/09/a.webp',
      mobileImageKey: null,
      position: 0,
      startsAt: '2026-09-01T00:00:00.000Z',
      endsAt: '2026-10-01T00:00:00.000Z',
      isActive: true,
    });
    expect(ok.ok).toBe(true);
    expect(await db.banner.count()).toBe(1);

    const bad = await callAs('MANAGER', adminUpsertBanner, {
      titleEn: 'X',
      titleSo: 'X',
      subtitleEn: null,
      subtitleSo: null,
      ctaLabelEn: null,
      ctaLabelSo: null,
      ctaHref: null,
      imageKey: 'banners/2026/09/b.webp',
      mobileImageKey: null,
      position: 1,
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-09-01T00:00:00.000Z',
      isActive: true,
    });
    expect(bad.ok).toBe(false);
  });

  it('replaces collection items and keeps their order', async () => {
    const a = await createProduct({ sku: 'A-1' });
    const b = await createProduct({ sku: 'B-1' });
    const created = await callAs('MANAGER', adminUpsertCollection, {
      slug: 'staff-picks',
      titleEn: 'Staff picks',
      titleSo: 'Doorashada shaqaalaha',
      position: 0,
      isActive: true,
      productIds: [b.id, a.id],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    let items = await db.collectionItem.findMany({
      where: { collectionId: created.data.id },
      orderBy: { position: 'asc' },
    });
    expect(items.map((i) => i.productId)).toEqual([b.id, a.id]);

    await callAs('MANAGER', adminUpsertCollection, {
      id: created.data.id,
      slug: 'staff-picks',
      titleEn: 'Staff picks',
      titleSo: 'Doorashada shaqaalaha',
      position: 0,
      isActive: true,
      productIds: [a.id],
    });
    items = await db.collectionItem.findMany({ where: { collectionId: created.data.id } });
    expect(items.map((i) => i.productId)).toEqual([a.id]);
  });

  it('saves a Markdown content page in both locales and is manager-only', async () => {
    const body = {
      slug: 'warranty',
      titleEn: 'Warranty',
      titleSo: 'Dammaanad',
      bodyEn: '# Warranty\n12 months.',
      bodySo: '# Dammaanad\n12 bilood.',
      isPublished: true,
    };
    expect((await callAs('STAFF', adminUpsertContentPage, body)).ok).toBe(false);
    expect((await callAs('MANAGER', adminUpsertContentPage, body)).ok).toBe(true);
    const page = await db.contentPage.findUniqueOrThrow({ where: { slug: 'warranty' } });
    expect(page.bodySo).toContain('12 bilood');
  });
});

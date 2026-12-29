import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import { adminMoveCategory, adminUpsertCategory } from '@/features/catalog/admin-actions';

const mkCat = (slug: string, parentId: string | null, path: string, depth: number) =>
  db.category.create({
    data: {
      slug,
      parentId,
      path,
      depth,
      translations: {
        create: [
          { locale: 'en', name: slug },
          { locale: 'so', name: slug },
        ],
      },
    },
  });

describe('moveCategory', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('rewrites path and depth for the node and every descendant', async () => {
    const computers = await mkCat('computers', null, 'computers', 0);
    const phones = await mkCat('phones', null, 'phones', 0);
    const laptops = await mkCat('laptops', computers.id, 'computers/laptops', 1);
    const gaming = await mkCat('gaming-laptops', laptops.id, 'computers/laptops/gaming-laptops', 2);

    const res = await callAs('MANAGER', adminMoveCategory, {
      categoryId: laptops.id,
      parentId: phones.id,
      position: 0,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.rewritten).toBe(1);

    const [movedLaptops, movedGaming] = await Promise.all([
      db.category.findUniqueOrThrow({ where: { id: laptops.id } }),
      db.category.findUniqueOrThrow({ where: { id: gaming.id } }),
    ]);
    expect(movedLaptops.path).toBe('phones/laptops');
    expect(movedLaptops.depth).toBe(1);
    expect(movedGaming.path).toBe('phones/laptops/gaming-laptops');
    expect(movedGaming.depth).toBe(2);
  });

  it('rejects cycles and moves that exceed depth 2', async () => {
    const a = await mkCat('a', null, 'a', 0);
    const b = await mkCat('b', a.id, 'a/b', 1);
    const c = await mkCat('c', b.id, 'a/b/c', 2);

    const cycle = await callAs('MANAGER', adminMoveCategory, {
      categoryId: a.id,
      parentId: c.id,
      position: 0,
    });
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) expect(cycle.error.code).toBe('VALIDATION_ERROR');

    const tooDeep = await callAs('MANAGER', adminMoveCategory, {
      categoryId: b.id,
      parentId: c.id,
      position: 0,
    });
    expect(tooDeep.ok).toBe(false);
    if (!tooDeep.ok) expect(tooDeep.error.code).toBe('VALIDATION_ERROR');
  });

  it('is manager-only and audits before/after paths', async () => {
    const a = await mkCat('a', null, 'a', 0);
    const b = await mkCat('b', null, 'b', 0);
    expect(
      (await callAs('STAFF', adminMoveCategory, { categoryId: b.id, parentId: a.id, position: 0 })).ok,
    ).toBe(false);

    await callAs('MANAGER', adminMoveCategory, { categoryId: b.id, parentId: a.id, position: 0 });
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'Category', entityId: b.id },
      orderBy: { createdAt: 'desc' },
    });
    expect((log.before as { path: string }).path).toBe('b');
    expect((log.after as { path: string }).path).toBe('a/b');
  });

  it('adminUpsertCategory creates with both translations and a computed path', async () => {
    const res = await callAs('MANAGER', adminUpsertCategory, {
      slug: 'cctv',
      parentId: null,
      position: 0,
      imageKey: null,
      iconName: 'Camera',
      isActive: true,
      attributeSetId: null,
      translations: [
        {
          locale: 'en',
          name: 'CCTV',
          description: 'Security cameras',
          metaTitle: 'CCTV',
          metaDescription: 'Buy CCTV',
        },
        {
          locale: 'so',
          name: 'CCTV',
          description: 'Kamarooyin amni',
          metaTitle: 'CCTV',
          metaDescription: 'Iibso CCTV',
        },
      ],
    });
    expect(res.ok).toBe(true);
    const cat = await db.category.findUniqueOrThrow({
      where: { slug: 'cctv' },
      include: { translations: true },
    });
    expect(cat.path).toBe('cctv');
    expect(cat.depth).toBe(0);
    expect(cat.translations).toHaveLength(2);
  });
});

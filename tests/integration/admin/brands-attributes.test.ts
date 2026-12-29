import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import {
  adminUpsertAttribute,
  adminUpsertAttributeSet,
  adminUpsertBrand,
} from '@/features/catalog/admin-actions';

describe('brand and attribute admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('creates and updates a brand, and is manager-only', async () => {
    const staffAttempt = await callAs('STAFF', adminUpsertBrand, {
      slug: 'anker',
      name: 'Anker',
      logoKey: null,
      description: null,
      websiteUrl: null,
      isFeatured: false,
      isActive: true,
    });
    expect(staffAttempt.ok).toBe(false);

    const created = await callAs('MANAGER', adminUpsertBrand, {
      slug: 'anker',
      name: 'Anker',
      logoKey: null,
      description: 'Chargers',
      websiteUrl: 'https://anker.com',
      isFeatured: true,
      isActive: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await callAs('MANAGER', adminUpsertBrand, {
      id: created.data.id,
      slug: 'anker',
      name: 'Anker Innovations',
      logoKey: 'brands/2026/09/x.png',
      description: 'Chargers',
      websiteUrl: 'https://anker.com',
      isFeatured: true,
      isActive: true,
    });
    expect(updated.ok).toBe(true);
    const brand = await db.brand.findUniqueOrThrow({ where: { id: created.data.id } });
    expect(brand.name).toBe('Anker Innovations');
    expect(brand.logoKey).toBe('brands/2026/09/x.png');
  });

  it('creates a SELECT attribute with options in both locales and reuses option ids on update', async () => {
    const created = await callAs('MANAGER', adminUpsertAttribute, {
      key: 'ram',
      type: 'SELECT',
      unit: 'GB',
      isFilterable: true,
      isComparable: true,
      position: 1,
      label: { en: 'RAM', so: 'RAM' },
      options: [
        { value: '8gb', position: 0, label: { en: '8 GB', so: '8 GB' } },
        { value: '16gb', position: 1, label: { en: '16 GB', so: '16 GB' } },
      ],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const attr = await db.attribute.findUniqueOrThrow({
      where: { id: created.data.id },
      include: { options: { include: { translations: true } }, translations: true },
    });
    expect(attr.translations).toHaveLength(2);
    expect(attr.options.map((o) => o.value).sort()).toEqual(['16gb', '8gb']);
    const eightGb = attr.options.find((o) => o.value === '8gb')!;

    await callAs('MANAGER', adminUpsertAttribute, {
      id: attr.id,
      key: 'ram',
      type: 'SELECT',
      unit: 'GB',
      isFilterable: true,
      isComparable: true,
      position: 1,
      label: { en: 'Memory', so: 'Xusuusta' },
      options: [
        { id: eightGb.id, value: '8gb', position: 0, label: { en: '8 GB', so: '8 GB' } },
        { value: '32gb', position: 1, label: { en: '32 GB', so: '32 GB' } },
      ],
    });
    const after = await db.attribute.findUniqueOrThrow({
      where: { id: attr.id },
      include: { options: true, translations: true },
    });
    expect(after.options.map((o) => o.value).sort()).toEqual(['32gb', '8gb']);
    expect(after.options.find((o) => o.value === '8gb')?.id).toBe(eightGb.id);
    expect(after.translations.find((t) => t.locale === 'so')?.label).toBe('Xusuusta');
  });

  it('rejects a SELECT attribute with no options', async () => {
    const res = await callAs('MANAGER', adminUpsertAttribute, {
      key: 'color',
      type: 'SELECT',
      unit: null,
      isFilterable: true,
      isComparable: true,
      position: 0,
      label: { en: 'Color', so: 'Midabka' },
      options: [],
    });
    expect(res.ok).toBe(false);
  });

  it('creates an attribute set with grouped, ordered, required items', async () => {
    const a = await callAs('MANAGER', adminUpsertAttribute, {
      key: 'screen_size',
      type: 'NUMBER',
      unit: 'inch',
      isFilterable: true,
      isComparable: true,
      position: 0,
      label: { en: 'Screen size', so: 'Cabbirka shaashadda' },
      options: [],
    });
    if (!a.ok) throw new Error('attribute create failed');
    const set = await callAs('MANAGER', adminUpsertAttributeSet, {
      name: 'Smartphones',
      items: [{ attributeId: a.data.id, groupName: 'Display', position: 0, isRequired: true }],
    });
    expect(set.ok).toBe(true);
    const row = await db.attributeSet.findFirstOrThrow({
      where: { name: 'Smartphones' },
      include: { attributes: true },
    });
    expect(row.attributes).toHaveLength(1);
    expect(row.attributes[0]?.groupName).toBe('Display');
    expect(row.attributes[0]?.isRequired).toBe(true);
  });
});

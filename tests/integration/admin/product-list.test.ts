import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { listAdminProducts } from '@/features/catalog/admin-queries';

describe('listAdminProducts', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('filters by status and search and sums available stock', async () => {
    await createProduct({
      name: 'Alpha Laptop',
      sku: 'AL-1',
      status: 'ACTIVE',
      variants: [{ priceUsdCents: 50000, stock: 7 }],
    });
    await createProduct({
      name: 'Beta Phone',
      sku: 'BP-1',
      status: 'DRAFT',
      variants: [{ priceUsdCents: 30000, stock: 0 }],
    });

    expect((await listAdminProducts({ sort: null, page: 1 })).total).toBe(2);

    const active = await listAdminProducts({ status: 'ACTIVE', sort: null, page: 1 });
    expect(active.items.map((i) => i.sku)).toEqual(['AL-1']);
    expect(active.items[0]?.stock).toBe(7);

    expect((await listAdminProducts({ q: 'beta', sort: null, page: 1 })).items[0]?.sku).toBe('BP-1');
    expect(
      (await listAdminProducts({ lowStock: true, sort: null, page: 1 })).items.map((i) => i.sku),
    ).toEqual(['BP-1']);
  });

  it('sorts by the default variant price in both directions', async () => {
    await createProduct({ name: 'Cheap', sku: 'C-1', variants: [{ priceUsdCents: 1000, stock: 5 }] });
    await createProduct({ name: 'Pricey', sku: 'P-1', variants: [{ priceUsdCents: 90000, stock: 5 }] });
    expect(
      (await listAdminProducts({ sort: { key: 'price', dir: 'asc' }, page: 1 })).items.map((i) => i.sku),
    ).toEqual(['C-1', 'P-1']);
    expect(
      (await listAdminProducts({ sort: { key: 'price', dir: 'desc' }, page: 1 })).items.map((i) => i.sku),
    ).toEqual(['P-1', 'C-1']);
  });

  it('excludes soft-deleted products', async () => {
    const p = await createProduct({ name: 'Gone', sku: 'G-1' });
    await db.product.update({ where: { id: p.id }, data: { deletedAt: new Date() } });
    expect((await listAdminProducts({ sort: null, page: 1 })).total).toBe(0);
  });
});

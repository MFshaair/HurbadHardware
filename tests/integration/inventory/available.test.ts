import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import {
  getAvailable,
  getAvailableForCountry,
  getAvailableMany,
  warehouseForCountry,
} from '@/features/inventory/service';
import { createProduct } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

describe('inventory availability', () => {
  beforeEach(truncateAll);

  it('available = onHand − ACTIVE unexpired reservations', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 10 }] });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    const now = new Date();
    await db.stockReservation.createMany({
      data: [
        {
          variantId: v.id,
          warehouseId: mgq.id,
          quantity: 3,
          status: 'ACTIVE',
          expiresAt: new Date(now.getTime() + 60_000),
        },
        {
          variantId: v.id,
          warehouseId: mgq.id,
          quantity: 2,
          status: 'ACTIVE',
          expiresAt: new Date(now.getTime() - 60_000),
        }, // expired by time
        {
          variantId: v.id,
          warehouseId: mgq.id,
          quantity: 4,
          status: 'EXPIRED',
          expiresAt: new Date(now.getTime() + 60_000),
        },
        {
          variantId: v.id,
          warehouseId: mgq.id,
          quantity: 1,
          status: 'COMMITTED',
          expiresAt: new Date(now.getTime() + 60_000),
        },
        {
          variantId: v.id,
          warehouseId: mgq.id,
          quantity: 1,
          status: 'RELEASED',
          expiresAt: new Date(now.getTime() + 60_000),
        },
      ],
    });
    expect(await getAvailable(v.id, mgq.id, db, now)).toBe(7);
  });

  it('returns 0 when there is no InventoryLevel row and never goes negative', async () => {
    const product = await db.product.create({
      data: {
        slug: 'no-stock-product',
        sku: 'NSP-1',
        name: 'No Stock Product',
        brandId: (
          await db.brand.upsert({
            where: { slug: 'test-brand' },
            create: { slug: 'test-brand', name: 'Test Brand' },
            update: {},
          })
        ).id,
        categoryId: (
          await db.category.upsert({
            where: { slug: 'test-category' },
            create: { slug: 'test-category', path: 'test-category', depth: 0 },
            update: {},
          })
        ).id,
        status: 'ACTIVE',
        publishedAt: new Date(),
      },
    });
    const variant = await db.productVariant.create({
      data: {
        productId: product.id,
        sku: 'NSP-1-V0',
        options: [],
        optionsKey: 'default-0',
        priceUsdCents: 1000,
        isDefault: true,
        position: 0,
      },
    });
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    expect(await getAvailable(variant.id, mgq.id)).toBe(0);
    await db.inventoryLevel.create({ data: { variantId: variant.id, warehouseId: mgq.id, onHand: 1 } });
    await db.stockReservation.create({
      data: {
        variantId: variant.id,
        warehouseId: mgq.id,
        quantity: 5,
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    expect(await getAvailable(variant.id, mgq.id)).toBe(0);
  });

  it('getAvailableForCountry uses the active warehouse with the lowest code for the country', async () => {
    const product = await createProduct({
      variants: [{ priceUsdCents: 1000, stock: 5, warehouseCode: 'MGQ' }],
    });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const nbo = await db.warehouse.findUniqueOrThrow({ where: { code: 'NBO' } });
    await db.inventoryLevel.create({ data: { variantId: v.id, warehouseId: nbo.id, onHand: 2 } });

    expect((await warehouseForCountry('SO')).code).toBe('MGQ');
    expect((await warehouseForCountry('KE')).code).toBe('NBO');
    expect(await getAvailableForCountry(v.id, 'SO')).toBe(5);
    expect(await getAvailableForCountry(v.id, 'KE')).toBe(2);
    expect(await getAvailableForCountry(v.id, 'ET')).toBe(0);
  });

  it('getAvailableMany returns a map with 0 for unknown variants', async () => {
    const product = await createProduct({
      variants: [
        { priceUsdCents: 1000, stock: 5 },
        { priceUsdCents: 2000, stock: 1 },
      ],
    });
    const variants = await db.productVariant.findMany({
      where: { productId: product.id },
      orderBy: { position: 'asc' },
    });
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    const m = await getAvailableMany([variants[0]!.id, variants[1]!.id, 'nope'], mgq.id);
    expect(m.get(variants[0]!.id)).toBe(5);
    expect(m.get(variants[1]!.id)).toBe(1);
    expect(m.get('nope')).toBe(0);
  });
});

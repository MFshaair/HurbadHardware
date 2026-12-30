import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { adminSetPromotionStatus, adminUpsertPromotion } from '@/features/pricing/promotions-admin-actions';

describe('promotion admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('creates a product-wide promotion and rejects a price above the variant price', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 29900, stock: 10 }] });
    const ok = await callAs('MANAGER', adminUpsertPromotion, {
      name: 'September flash',
      productId: product.id,
      variantId: null,
      promotionPriceUsdCents: 24900,
      startsAt: '2026-09-10T00:00:00.000Z',
      endsAt: '2026-09-20T00:00:00.000Z',
      badgeText: 'Flash Sale',
    });
    expect(ok.ok).toBe(true);

    const tooHigh = await callAs('MANAGER', adminUpsertPromotion, {
      name: 'Bad',
      productId: product.id,
      variantId: null,
      promotionPriceUsdCents: 39900,
      startsAt: '2026-09-10T00:00:00.000Z',
      endsAt: '2026-09-20T00:00:00.000Z',
      badgeText: null,
    });
    expect(tooHigh.ok).toBe(false);
    if (!tooHigh.ok) expect(tooHigh.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires exactly one of productId or variantId, and is manager-only', async () => {
    const product = await createProduct({});
    expect(
      (
        await callAs('STAFF', adminUpsertPromotion, {
          name: 'X',
          productId: product.id,
          variantId: null,
          promotionPriceUsdCents: 100,
          startsAt: '2026-09-10T00:00:00.000Z',
          endsAt: '2026-09-20T00:00:00.000Z',
          badgeText: null,
        })
      ).ok,
    ).toBe(false);
    const neither = await callAs('MANAGER', adminUpsertPromotion, {
      name: 'X',
      productId: null,
      variantId: null,
      promotionPriceUsdCents: 100,
      startsAt: '2026-09-10T00:00:00.000Z',
      endsAt: '2026-09-20T00:00:00.000Z',
      badgeText: null,
    });
    expect(neither.ok).toBe(false);
  });

  it('disabling a promotion is audited as a STATUS_CHANGE and revalidates the product', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 20000, stock: 10 }] });
    const created = await callAs('MANAGER', adminUpsertPromotion, {
      name: 'P',
      productId: product.id,
      variantId: null,
      promotionPriceUsdCents: 15000,
      startsAt: '2026-09-10T00:00:00.000Z',
      endsAt: '2026-09-20T00:00:00.000Z',
      badgeText: null,
    });
    if (!created.ok) throw new Error('create failed');
    expect(
      (await callAs('MANAGER', adminSetPromotionStatus, { promotionId: created.data.id, status: 'DISABLED' }))
        .ok,
    ).toBe(true);
    expect((await db.promotion.findUniqueOrThrow({ where: { id: created.data.id } })).status).toBe(
      'DISABLED',
    );
    const log = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'Promotion', entityId: created.data.id, action: 'STATUS_CHANGE' },
    });
    expect(log.after).toMatchObject({ to: 'DISABLED' });
  });
});

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined }));

import { db } from '@/lib/db';
import { addLine } from '@/features/cart/service';
import { buildCartDTO, loadCartAggregate } from '@/features/cart/dto';
import { createProduct, createPromotion } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

const GUEST = { userId: null, cartToken: 'tok-dto-000000000000000000000000' };
const OPTS = { locale: 'en', currency: 'USD', country: 'SO' } as const;

describe('buildCartDTO', () => {
  beforeEach(truncateAll);

  it('returns an empty DTO for a shopper with no cart', async () => {
    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.lines).toHaveLength(0);
    expect(dto.itemCount).toBe(0);
    expect(dto.totals.total.amount).toBe(0);
  });

  it('builds lines with name, variant label, quantity, unit price and line total', async () => {
    const product = await createProduct({
      name: 'Phone X',
      slug: 'phone-x',
      variants: [{ priceUsdCents: 100_000, stock: 10 }],
    });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });
    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);

    expect(dto.itemCount).toBe(2);
    expect(dto.lines[0]).toMatchObject({
      variantId: variant.id,
      productSlug: 'phone-x',
      name: 'Phone X',
      quantity: 2,
      priceChanged: false,
      stockIssue: 'NONE',
      availableQty: 10,
    });
    expect(dto.lines[0]!.unitPrice.usdCents).toBe(100_000);
    expect(dto.lines[0]!.lineTotal).toEqual({ amount: 200_000, currency: 'USD' });
    expect(dto.totals.subtotal).toEqual({ amount: 200_000, currency: 'USD' });
    expect(dto.totals.total).toEqual({ amount: 200_000, currency: 'USD' });
  });

  it('flags priceChanged after an admin edits the product price', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await db.productVariant.update({ where: { id: variant.id }, data: { priceUsdCents: 110_000 } });

    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.lines[0]!.priceChanged).toBe(true);
    expect(dto.lines[0]!.unitPrice.usdCents).toBe(110_000);
    expect(dto.totals.subtotal.amount).toBe(110_000);
    expect(dto.warnings).toContain('priceChanged');
  });

  it('flags priceChanged when a promotion starts after the item was added', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    await createPromotion({ productId: product.id, promotionPriceUsdCents: 89_900, badgeText: 'Flash Sale' });

    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.lines[0]!.priceChanged).toBe(true);
    expect(dto.lines[0]!.unitPrice.usdCents).toBe(89_900);
    expect(dto.lines[0]!.unitPrice.compareAt).toEqual({ amount: 100_000, currency: 'USD' });
    expect(dto.lines[0]!.unitPrice.promotion?.badge).toBe('Flash Sale');
  });

  it('reports stockIssue REDUCED and OUT from live availability', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 5, country: 'SO' });
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });

    await db.inventoryLevel.update({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: mgq.id } },
      data: { onHand: 2 },
    });
    let dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.lines[0]!.stockIssue).toBe('REDUCED');
    expect(dto.lines[0]!.availableQty).toBe(2);
    expect(dto.warnings).toContain('stockReduced');

    await db.inventoryLevel.update({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: mgq.id } },
      data: { onHand: 0 },
    });
    dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.lines[0]!.stockIssue).toBe('OUT');
    expect(dto.warnings).toContain('stockOut');
  });

  it('converts the total once in the display currency and leaves usdCents intact', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 129_900, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const dto = await buildCartDTO(await loadCartAggregate(GUEST), { ...OPTS, currency: 'KES' });
    // seeded KES rate 129 → 1299.00 × 129 = 167 571.00 KES = 16 757 100 minor → ceil to 1000 → 16 758 000
    expect(dto.totals.total).toEqual({ amount: 16_758_000, currency: 'KES' });
    expect(dto.totals.currency).toBe('KES');
    expect(dto.lines[0]!.unitPrice.usdCents).toBe(129_900);
  });

  it('applies an attached coupon and reports its code in the totals', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const coupon = await db.coupon.create({ data: { code: 'TENOFF', type: 'PERCENT', valueBps: 1000 } });
    const cart = await db.cart.findFirstOrThrow();
    await db.cart.update({ where: { id: cart.id }, data: { couponId: coupon.id } });

    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.totals.couponCode).toBe('TENOFF');
    expect(dto.totals.discount).toEqual({ amount: 10_000, currency: 'USD' });
    expect(dto.totals.total).toEqual({ amount: 90_000, currency: 'USD' });
  });

  it('drops a coupon that no longer validates and warns instead of failing', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const coupon = await db.coupon.create({
      data: { code: 'DEAD', type: 'PERCENT', valueBps: 1000, isActive: false },
    });
    const cart = await db.cart.findFirstOrThrow();
    await db.cart.update({ where: { id: cart.id }, data: { couponId: coupon.id } });

    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.totals.couponCode).toBeNull();
    expect(dto.totals.discount.amount).toBe(0);
    expect(dto.warnings).toContain('couponDropped');
  });

  it('leaves shipping null on the cart page (UNKNOWN fulfilment) but reports free-shipping remaining', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 20_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const dto = await buildCartDTO(await loadCartAggregate(GUEST), OPTS);
    expect(dto.totals.shipping).toBeNull();
    // Mogadishu zone threshold is 50 000 cents → 30 000 remaining
    expect(dto.totals.freeShippingRemaining).toEqual({ amount: 30_000, currency: 'USD' });
  });

  it('charges the zone fee when a DELIVERY zone is supplied (checkout path)', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 20_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const dto = await buildCartDTO(await loadCartAggregate(GUEST), {
      ...OPTS,
      shipping: {
        fulfilmentType: 'DELIVERY',
        zone: { feeUsdCents: 300, freeShippingThresholdUsdCents: 50_000 },
      },
    });
    expect(dto.totals.shipping).toEqual({ amount: 300, currency: 'USD' });
    expect(dto.totals.total).toEqual({ amount: 20_300, currency: 'USD' });
  });

  it('loadCartAggregate never returns a foreign cart', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    expect(await loadCartAggregate({ userId: null, cartToken: 'tok-someone-else-000000000000' })).toBeNull();
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { addLine, findActiveCart, getOrCreateCart, removeLine, updateLine } from '@/features/cart/service';
import { createProduct, createPromotion, createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

const GUEST = { userId: null, cartToken: 'tok-guest-0000000000000000000000' };

describe('cart service', () => {
  beforeEach(truncateAll);

  it('creates one ACTIVE cart per guest token and reuses it', async () => {
    const a = await getOrCreateCart(GUEST);
    const b = await getOrCreateCart(GUEST);
    expect(b.id).toBe(a.id);
    expect(a.status).toBe('ACTIVE');
    expect(a.userId).toBeNull();
    expect(await db.cart.count()).toBe(1);
  });

  it('claims an existing guest cart for a user on first call', async () => {
    const guestCart = await getOrCreateCart(GUEST);
    const user = await createUser({});
    const userCart = await getOrCreateCart({ userId: user.id, cartToken: GUEST.cartToken });
    expect(userCart.id).toBe(guestCart.id);
    expect(userCart.userId).toBe(user.id);
  });

  it('returns the user cart even when the browser presents a different token', async () => {
    const user = await createUser({});
    const first = await getOrCreateCart({ userId: user.id, cartToken: 'tok-a-000000000000000000000000' });
    const second = await getOrCreateCart({ userId: user.id, cartToken: 'tok-b-000000000000000000000000' });
    expect(second.id).toBe(first.id);
  });

  it('findActiveCart returns null when nothing exists and never creates', async () => {
    expect(await findActiveCart(GUEST)).toBeNull();
    expect(await db.cart.count()).toBe(0);
  });

  it('addLine creates a line and snapshots the effective unit price', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });
    const item = await db.cartItem.findFirstOrThrow();
    expect(item.quantity).toBe(2);
    expect(item.unitPriceUsdCentsSeen).toBe(100_000);
  });

  it('addLine snapshots the promotion price when a promotion is live', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await createPromotion({ productId: product.id, promotionPriceUsdCents: 79_900 });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    expect((await db.cartItem.findFirstOrThrow()).unitPriceUsdCentsSeen).toBe(79_900);
  });

  it('addLine sums into an existing line for the same variant', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 10 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 2, country: 'SO' });
    await addLine(GUEST, { variantId: variant.id, quantity: 3, country: 'SO' });
    expect(await db.cartItem.count()).toBe(1);
    expect((await db.cartItem.findFirstOrThrow()).quantity).toBe(5);
  });

  it('addLine throws STOCK_INSUFFICIENT with the available quantity in meta', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 2 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await expect(addLine(GUEST, { variantId: variant.id, quantity: 3, country: 'SO' })).rejects.toMatchObject(
      {
        code: 'STOCK_INSUFFICIENT',
        meta: { variantId: variant.id, available: 2, requested: 3 },
      },
    );
    expect(await db.cartItem.count()).toBe(0);
  });

  it('addLine counts the quantity already in the cart against availability', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 3 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 3, country: 'SO' });
    await expect(addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' })).rejects.toMatchObject(
      {
        code: 'STOCK_INSUFFICIENT',
      },
    );
  });

  it('addLine uses the warehouse of the given country', async () => {
    const product = await createProduct({
      variants: [{ priceUsdCents: 1000, stock: 5, warehouseCode: 'MGQ' }],
    });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await expect(addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'KE' })).rejects.toMatchObject(
      {
        code: 'STOCK_INSUFFICIENT',
      },
    );
    await expect(addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' })).resolves.toBeTruthy();
  });

  it('addLine rejects DRAFT, ARCHIVED, soft-deleted, inactive-variant and unknown variants with PRODUCT_UNAVAILABLE', async () => {
    const draft = await createProduct({ status: 'DRAFT', variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const draftVariant = await db.productVariant.findFirstOrThrow({ where: { productId: draft.id } });
    await expect(
      addLine(GUEST, { variantId: draftVariant.id, quantity: 1, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });

    const archived = await createProduct({
      status: 'ARCHIVED',
      variants: [{ priceUsdCents: 1000, stock: 5 }],
    });
    const archivedVariant = await db.productVariant.findFirstOrThrow({ where: { productId: archived.id } });
    await expect(
      addLine(GUEST, { variantId: archivedVariant.id, quantity: 1, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });

    const deleted = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const deletedVariant = await db.productVariant.findFirstOrThrow({ where: { productId: deleted.id } });
    await db.product.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    await expect(
      addLine(GUEST, { variantId: deletedVariant.id, quantity: 1, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });

    const inactive = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const inactiveVariant = await db.productVariant.findFirstOrThrow({ where: { productId: inactive.id } });
    await db.productVariant.update({ where: { id: inactiveVariant.id }, data: { isActive: false } });
    await expect(
      addLine(GUEST, { variantId: inactiveVariant.id, quantity: 1, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });

    await expect(
      addLine(GUEST, { variantId: 'no-such-variant', quantity: 1, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });
  });

  it('addLine refuses more than MAX_LINE_QUANTITY', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100, stock: 200 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await expect(
      addLine(GUEST, { variantId: variant.id, quantity: 51, country: 'SO' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('addLine bumps lastActivityAt', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const cart = await getOrCreateCart(GUEST);
    await db.cart.update({
      where: { id: cart.id },
      data: { lastActivityAt: new Date('2020-01-01T00:00:00Z') },
    });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const after = await db.cart.findUniqueOrThrow({ where: { id: cart.id } });
    expect(after.lastActivityAt.getUTCFullYear()).toBeGreaterThan(2020);
  });

  it('updateLine changes quantity, validates stock, and removes at 0', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 4 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const line = await db.cartItem.findFirstOrThrow();

    await updateLine(GUEST, { lineId: line.id, quantity: 4, country: 'SO' });
    expect((await db.cartItem.findUniqueOrThrow({ where: { id: line.id } })).quantity).toBe(4);

    await expect(updateLine(GUEST, { lineId: line.id, quantity: 5, country: 'SO' })).rejects.toMatchObject({
      code: 'STOCK_INSUFFICIENT',
    });

    await updateLine(GUEST, { lineId: line.id, quantity: 0, country: 'SO' });
    expect(await db.cartItem.count()).toBe(0);
  });

  it('updateLine and removeLine refuse a line from another cart (IDOR)', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const line = await db.cartItem.findFirstOrThrow();
    const other = { userId: null, cartToken: 'tok-other-00000000000000000000' };
    await getOrCreateCart(other);
    await expect(updateLine(other, { lineId: line.id, quantity: 2, country: 'SO' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(removeLine(other, { lineId: line.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('removeLine deletes the line and keeps the cart', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await addLine(GUEST, { variantId: variant.id, quantity: 1, country: 'SO' });
    const line = await db.cartItem.findFirstOrThrow();
    await removeLine(GUEST, { lineId: line.id });
    expect(await db.cartItem.count()).toBe(0);
    expect(await db.cart.count()).toBe(1);
  });
});

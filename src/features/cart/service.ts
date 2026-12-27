import type { Cart, CountryCode } from '@prisma/client';
import { db, type DbClient } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getAvailableForCountry } from '@/features/inventory';
import { getEffectivePrice } from '@/features/pricing';

export type { DbClient };
export interface CartIdentity {
  userId: string | null;
  cartToken: string;
}

/** Mirrors the CHECK constraint `cart_item_qty_pos` in 03 §2. */
export const MAX_LINE_QUANTITY = 50;

export async function findActiveCart(identity: CartIdentity, client: DbClient = db): Promise<Cart | null> {
  if (identity.userId !== null) {
    const mine = await client.cart.findFirst({
      where: { userId: identity.userId, status: 'ACTIVE' },
      orderBy: { lastActivityAt: 'desc' },
    });
    if (mine) return mine;
  }
  return client.cart.findFirst({ where: { token: identity.cartToken, status: 'ACTIVE' } });
}

export async function getOrCreateCart(identity: CartIdentity, client: DbClient = db): Promise<Cart> {
  const existing = await findActiveCart(identity, client);
  if (existing) {
    // A signed-in shopper arriving with an unclaimed guest cart adopts it. When the user already
    // has a cart of their own, findActiveCart returned that one and mergeGuestCartIntoUser (Task 8)
    // folds the guest lines in on sign-in.
    if (identity.userId !== null && existing.userId === null) {
      return client.cart.update({
        where: { id: existing.id },
        data: { userId: identity.userId, lastActivityAt: new Date() },
      });
    }
    return existing;
  }
  return client.cart.create({ data: { token: identity.cartToken, userId: identity.userId } });
}

export async function touch(cartId: string, client: DbClient = db): Promise<void> {
  await client.cart.update({ where: { id: cartId }, data: { lastActivityAt: new Date() } });
}

async function loadPurchasableVariant(variantId: string, client: DbClient) {
  const variant = await client.productVariant.findUnique({
    where: { id: variantId },
    include: { product: { include: { promotions: true } }, promotions: true },
  });
  if (
    !variant ||
    !variant.isActive ||
    variant.product.deletedAt !== null ||
    variant.product.status !== 'ACTIVE'
  ) {
    throw new AppError('PRODUCT_UNAVAILABLE', 'This item is not available', { variantId }, 404);
  }
  return variant;
}

type PurchasableVariant = Awaited<ReturnType<typeof loadPurchasableVariant>>;

function snapshotUnitPrice(variant: PurchasableVariant, now: Date): number {
  const promotions = [...variant.product.promotions, ...variant.promotions];
  return getEffectivePrice(
    {
      id: variant.id,
      productId: variant.productId,
      priceUsdCents: variant.priceUsdCents,
      compareAtUsdCents: variant.compareAtUsdCents,
    },
    promotions,
    now,
  ).unitUsdCents;
}

function assertQuantity(quantity: number, min: number): void {
  if (!Number.isInteger(quantity) || quantity < min || quantity > MAX_LINE_QUANTITY) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Quantity must be an integer between ${min} and ${MAX_LINE_QUANTITY}`,
      { quantity },
    );
  }
}

export async function addLine(
  identity: CartIdentity,
  input: { variantId: string; quantity: number; country: CountryCode },
  client: DbClient = db,
): Promise<Cart> {
  assertQuantity(input.quantity, 1);
  const now = new Date();
  const variant = await loadPurchasableVariant(input.variantId, client);
  const cart = await getOrCreateCart(identity, client);
  const existing = await client.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId: input.variantId } },
  });
  const desired = (existing?.quantity ?? 0) + input.quantity;
  assertQuantity(desired, 1);

  const available = await getAvailableForCountry(input.variantId, input.country, client, now);
  if (desired > available) {
    throw new AppError('STOCK_INSUFFICIENT', 'Not enough stock', {
      variantId: input.variantId,
      available,
      requested: desired,
    });
  }

  const unitPriceUsdCentsSeen = snapshotUnitPrice(variant, now);
  await client.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId: input.variantId } },
    create: { cartId: cart.id, variantId: input.variantId, quantity: desired, unitPriceUsdCentsSeen },
    update: { quantity: desired, unitPriceUsdCentsSeen },
  });
  return client.cart.update({ where: { id: cart.id }, data: { lastActivityAt: now } });
}

async function ownedLine(identity: CartIdentity, lineId: string, client: DbClient) {
  const cart = await findActiveCart(identity, client);
  if (!cart) throw new AppError('NOT_FOUND', 'Cart not found', { lineId }, 404);
  const line = await client.cartItem.findFirst({ where: { id: lineId, cartId: cart.id } });
  if (!line) throw new AppError('NOT_FOUND', 'Cart line not found', { lineId }, 404);
  return { cart, line };
}

export async function updateLine(
  identity: CartIdentity,
  input: { lineId: string; quantity: number; country: CountryCode },
  client: DbClient = db,
): Promise<Cart> {
  const { cart, line } = await ownedLine(identity, input.lineId, client);
  if (input.quantity === 0) {
    await client.cartItem.delete({ where: { id: line.id } });
    return client.cart.update({ where: { id: cart.id }, data: { lastActivityAt: new Date() } });
  }
  assertQuantity(input.quantity, 1);
  const now = new Date();
  const available = await getAvailableForCountry(line.variantId, input.country, client, now);
  if (input.quantity > available) {
    throw new AppError('STOCK_INSUFFICIENT', 'Not enough stock', {
      variantId: line.variantId,
      available,
      requested: input.quantity,
    });
  }
  await client.cartItem.update({ where: { id: line.id }, data: { quantity: input.quantity } });
  return client.cart.update({ where: { id: cart.id }, data: { lastActivityAt: now } });
}

export async function removeLine(
  identity: CartIdentity,
  input: { lineId: string },
  client: DbClient = db,
): Promise<Cart> {
  const { cart, line } = await ownedLine(identity, input.lineId, client);
  await client.cartItem.delete({ where: { id: line.id } });
  return client.cart.update({ where: { id: cart.id }, data: { lastActivityAt: new Date() } });
}

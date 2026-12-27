import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getAvailableForCountry } from '@/features/inventory';
import { MAX_LINE_QUANTITY } from './service';

/**
 * K1: called from Auth.js `events.signIn`. Sums the guest cart into the user's ACTIVE cart,
 * capping each merged line at live availability for the user's country. Never throws into the
 * sign-in flow — a merge failure is logged and swallowed.
 */
export async function mergeGuestCartIntoUser(guestToken: string, userId: string): Promise<void> {
  if (!guestToken) return;
  try {
    const guest = await db.cart.findFirst({
      where: { token: guestToken, status: 'ACTIVE' },
      include: { items: true },
    });
    if (!guest) return;
    if (guest.userId === userId) return; // already this user's cart; nothing to merge

    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { country: true } });

    const target = await db.cart.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { lastActivityAt: 'desc' },
      include: { items: true },
    });

    if (!target) {
      await db.$transaction(async (tx) => {
        for (const item of guest.items) {
          const available = await getAvailableForCountry(item.variantId, user.country, tx);
          const quantity = Math.min(item.quantity, available, MAX_LINE_QUANTITY);
          if (quantity <= 0) {
            await tx.cartItem.delete({ where: { id: item.id } });
          } else if (quantity !== item.quantity) {
            await tx.cartItem.update({ where: { id: item.id }, data: { quantity } });
          }
        }
        await tx.cart.update({ where: { id: guest.id }, data: { userId, lastActivityAt: new Date() } });
      });
      return;
    }

    await db.$transaction(async (tx) => {
      for (const item of guest.items) {
        const existing = target.items.find((i) => i.variantId === item.variantId);
        const available = await getAvailableForCountry(item.variantId, user.country, tx);
        const wanted = (existing?.quantity ?? 0) + item.quantity;
        const quantity = Math.min(wanted, available, MAX_LINE_QUANTITY);

        if (quantity <= 0) {
          if (existing) await tx.cartItem.delete({ where: { id: existing.id } });
          continue;
        }
        if (existing) {
          await tx.cartItem.update({ where: { id: existing.id }, data: { quantity } });
        } else {
          await tx.cartItem.create({
            data: {
              cartId: target.id,
              variantId: item.variantId,
              quantity,
              unitPriceUsdCentsSeen: item.unitPriceUsdCentsSeen,
            },
          });
        }
      }

      await tx.cart.update({
        where: { id: target.id },
        data: {
          couponId: target.couponId ?? guest.couponId,
          contactPhone: target.contactPhone ?? guest.contactPhone,
          contactEmail: target.contactEmail ?? guest.contactEmail,
          lastActivityAt: new Date(),
        },
      });
      await tx.cart.update({ where: { id: guest.id }, data: { status: 'MERGED' } });
    });
  } catch (error) {
    logger.error('cart merge failed', { guestToken, userId, error: String(error) });
  }
}

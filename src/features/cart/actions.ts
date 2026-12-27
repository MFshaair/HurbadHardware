'use server';

import { cookies } from 'next/headers';
import { createAction } from '@/lib/action';
import type { ActionContext } from '@/lib/action';
import { COOKIES, ONE_YEAR_SECONDS } from '@/lib/cookies';
import { buildCartDTO, loadCartAggregate } from './dto';
import type { CartDTO } from './dto';
import { setUserCurrency } from '@/features/users/preferences';
import {
  addLine,
  applyCouponToCart,
  captureContact,
  removeCouponFromCart,
  removeLine,
  setCurrency,
  updateLine,
} from './service';
import type { CartIdentity } from './service';
import {
  addToCartSchema,
  applyCouponSchema,
  captureCartContactSchema,
  removeCartLineSchema,
  removeCouponSchema,
  setCartCurrencySchema,
  updateCartLineSchema,
} from './schemas';

const CART_RATELIMIT = { key: 'cart:ip', limit: 120, windowSeconds: 60, by: 'ip' } as const;

function identityOf(ctx: ActionContext): CartIdentity {
  return { userId: ctx.userId, cartToken: ctx.cartToken };
}

async function currentCartDTO(ctx: ActionContext, currency = ctx.currency): Promise<CartDTO> {
  const aggregate = await loadCartAggregate(identityOf(ctx));
  return buildCartDTO(aggregate, { locale: ctx.locale, currency, country: ctx.country });
}

export const addToCart = createAction({
  schema: addToCartSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<CartDTO> => {
    await addLine(identityOf(ctx), {
      variantId: input.variantId,
      quantity: input.quantity,
      country: ctx.country,
    });
    return currentCartDTO(ctx);
  },
});

export const updateCartLine = createAction({
  schema: updateCartLineSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<CartDTO> => {
    await updateLine(identityOf(ctx), {
      lineId: input.lineId,
      quantity: input.quantity,
      country: ctx.country,
    });
    return currentCartDTO(ctx);
  },
});

export const removeCartLine = createAction({
  schema: removeCartLineSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<CartDTO> => {
    await removeLine(identityOf(ctx), { lineId: input.lineId });
    return currentCartDTO(ctx);
  },
});

export const applyCoupon = createAction({
  schema: applyCouponSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<CartDTO> => {
    await applyCouponToCart(identityOf(ctx), { code: input.code });
    return currentCartDTO(ctx);
  },
});

export const removeCoupon = createAction({
  schema: removeCouponSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (_input, ctx): Promise<CartDTO> => {
    await removeCouponFromCart(identityOf(ctx));
    return currentCartDTO(ctx);
  },
});

/** M4 / RECONCILIATION B9: cart currency + `hh_currency` cookie + `User.currency` when signed in. */
export const setCartCurrency = createAction({
  schema: setCartCurrencySchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<CartDTO> => {
    await setCurrency(identityOf(ctx), input.currency);
    (await cookies()).set(COOKIES.currency, input.currency, {
      path: '/',
      sameSite: 'lax',
      maxAge: ONE_YEAR_SECONDS,
    });
    if (ctx.userId !== null) await setUserCurrency(ctx.userId, input.currency);
    return currentCartDTO(ctx, input.currency);
  },
});

/** K5: identify the cart for the Phase 4 abandonment reminder. */
export const captureCartContact = createAction({
  schema: captureCartContactSchema,
  auth: 'public',
  ratelimit: CART_RATELIMIT,
  handler: async (input, ctx): Promise<null> => {
    await captureContact(identityOf(ctx), { phone: input.phone, email: input.email });
    return null;
  },
});

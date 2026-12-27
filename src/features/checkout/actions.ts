'use server';

import { z } from 'zod';
import { createAction } from '@/lib/action';
import type { ActionContext } from '@/lib/action';
import type { CheckoutStateDTO } from './dto';
import {
  placeOrderSchema,
  saveCheckoutContactSchema,
  saveCheckoutDeliverySchema,
  saveCheckoutPaymentSchema,
} from './schemas';
import {
  getCheckoutState as readState,
  placeOrder as placeOrderService,
  saveContact,
  saveDelivery,
  savePayment,
} from './service';
import type { CheckoutContext, PlaceOrderResult } from './service';

const CHECKOUT_RATELIMIT = { key: 'cart:ip', limit: 120, windowSeconds: 60, by: 'ip' } as const;

function toCheckoutContext(ctx: ActionContext): CheckoutContext {
  return {
    userId: ctx.userId,
    cartToken: ctx.cartToken,
    locale: ctx.locale,
    currency: ctx.currency,
    country: ctx.country,
  };
}

export const getCheckoutState = createAction({
  schema: z.object({}),
  auth: 'public',
  handler: async (_input, ctx): Promise<CheckoutStateDTO> => readState(toCheckoutContext(ctx)),
});

export const saveCheckoutContact = createAction({
  schema: saveCheckoutContactSchema,
  auth: 'public',
  ratelimit: CHECKOUT_RATELIMIT,
  handler: async (input, ctx): Promise<CheckoutStateDTO> => saveContact(toCheckoutContext(ctx), input),
});

export const saveCheckoutDelivery = createAction({
  schema: saveCheckoutDeliverySchema,
  auth: 'public',
  ratelimit: CHECKOUT_RATELIMIT,
  handler: async (input, ctx): Promise<CheckoutStateDTO> => saveDelivery(toCheckoutContext(ctx), input),
});

export const saveCheckoutPayment = createAction({
  schema: saveCheckoutPaymentSchema,
  auth: 'public',
  ratelimit: CHECKOUT_RATELIMIT,
  handler: async (input, ctx): Promise<CheckoutStateDTO> => savePayment(toCheckoutContext(ctx), input),
});

export const placeOrder = createAction({
  schema: placeOrderSchema,
  auth: 'public',
  ratelimit: { key: 'checkout:place:ip', limit: 10, windowSeconds: 600, by: 'ip' },
  handler: async (input, ctx): Promise<PlaceOrderResult> =>
    placeOrderService(toCheckoutContext(ctx), input, ctx.ip),
});

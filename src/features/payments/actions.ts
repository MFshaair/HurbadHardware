'use server';

import { createAction } from '@/lib/action';
import { pollPaymentStatusSchema, retryPaymentSchema } from './schemas';
import { pollPaymentStatus as pollService, retryPaymentService } from './service';
import type { StartPaymentResult } from './service';

export const retryPayment = createAction({
  schema: retryPaymentSchema,
  auth: 'public',
  ratelimit: { key: 'checkout:place:ip', limit: 10, windowSeconds: 600, by: 'ip' },
  handler: async (input, ctx): Promise<StartPaymentResult> =>
    retryPaymentService({
      ...input,
      locale: ctx.locale,
      access: { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken },
    }),
});

export const pollPaymentStatus = createAction({
  schema: pollPaymentStatusSchema,
  auth: 'public',
  ratelimit: { key: 'payment:poll:token', limit: 30, windowSeconds: 60, by: 'ip+user' },
  handler: async (input, ctx) =>
    pollService(input.paymentId, { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken }),
});

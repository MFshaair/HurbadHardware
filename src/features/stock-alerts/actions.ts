'use server';

import { createAction } from '@/lib/action';
import { verifyHuman } from '@/lib/human';
import { subscribeStockAlert as subscribe } from './service';
import { subscribeStockAlertSchema } from './schemas';

export const subscribeStockAlert = createAction({
  schema: subscribeStockAlertSchema,
  auth: 'public',
  ratelimit: { key: 'stockalert:ip', limit: 5, windowSeconds: 3600, by: 'ip' },
  handler: async (input, ctx): Promise<null> => {
    await verifyHuman(ctx);
    await subscribe({
      variantId: input.variantId,
      userId: ctx.userId,
      phone: input.phone,
      email: input.email,
      locale: ctx.locale,
    });
    return null;
  },
});

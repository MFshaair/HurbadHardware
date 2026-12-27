'use server';

import { createAction } from '@/lib/action';
import { toggleWishlistItem } from './service';
import { toggleWishlistSchema } from './schemas';

export const toggleWishlist = createAction({
  schema: toggleWishlistSchema,
  auth: 'user',
  ratelimit: { key: 'cart:ip', limit: 120, windowSeconds: 60, by: 'ip' },
  handler: async (input, ctx): Promise<{ inWishlist: boolean }> => {
    // `auth: 'user'` guarantees ctx.userId; the assertion keeps strict mode honest.
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return toggleWishlistItem(ctx.userId, input.productId);
  },
});

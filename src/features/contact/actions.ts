'use server';

import { createAction } from '@/lib/action';
import { verifyHuman } from '@/lib/human';
import { contactSchema } from './schemas';
import { submitContactMessage } from './service';

export const submitContact = createAction({
  schema: contactSchema,
  auth: 'public',
  // 11-security.md §4 table extension added in Task 1: contact:ip = 5 / 1 h.
  ratelimit: { key: 'contact:ip', limit: 5, windowSeconds: 3600, by: 'ip' },
  handler: async (input, ctx) => {
    await verifyHuman(ctx);
    await submitContactMessage(input, ctx.ip);
  },
});

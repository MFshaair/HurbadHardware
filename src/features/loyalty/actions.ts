'use server';

import { z } from 'zod';
import { createAction } from '@/lib/action';
import { getLoyaltySummary as getLoyaltySummaryService } from './service';

export const getLoyaltySummary = createAction({
  schema: z.object({}),
  auth: 'user',
  handler: (_input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return getLoyaltySummaryService(ctx.userId);
  },
});

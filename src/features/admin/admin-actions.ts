'use server';

import { createAction } from '@/lib/action';
import { globalSearchSchema } from './schemas';
import { globalSearch } from './search';

export const adminGlobalSearch = createAction({
  schema: globalSearchSchema,
  auth: 'staff',
  handler: async ({ q }) => globalSearch(q),
});

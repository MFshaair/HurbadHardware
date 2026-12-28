'use server';

import { createAction } from '@/lib/action';
import { auditListSchema, globalSearchSchema } from './schemas';
import { globalSearch } from './search';
import { listAuditLog } from './audit-queries';

export const adminGlobalSearch = createAction({
  schema: globalSearchSchema,
  auth: 'staff',
  handler: async ({ q }) => globalSearch(q),
});

export const adminListAuditLog = createAction({
  schema: auditListSchema,
  auth: 'manager',
  handler: async (input) => listAuditLog(input),
});

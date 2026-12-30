'use server';

import { createAction } from '@/lib/action';
import { serializeForAudit } from '@/features/admin/audit';
import {
  addCustomerNoteSchema,
  adminListCustomersSchema,
  blockCustomerSchema,
  exportCustomerSchema,
  scrubCustomerSchema,
} from './schemas';
import { addCustomerNote, blockUser, exportCustomerJson, scrubUser } from './service';
import { getAdminCustomer, listAdminCustomers } from './admin-queries';

export const adminListCustomers = createAction({
  schema: adminListCustomersSchema,
  auth: 'staff',
  handler: async (input) => listAdminCustomers(input),
});

export const adminGetCustomer = createAction({
  schema: exportCustomerSchema,
  auth: 'staff',
  handler: async (input) => getAdminCustomer(input.userId),
});

export const adminAddCustomerNote = createAction({
  schema: addCustomerNoteSchema,
  auth: 'staff',
  audit: { entityType: 'User', action: 'UPDATE', entityId: (input) => input.userId },
  handler: async (input, ctx) => {
    const note = await addCustomerNote(input.userId, ctx.userId ?? '', input.body);
    ctx.audit.setAfter({ noteId: note.id, body: input.body });
    return { id: note.id };
  },
});

export const adminExportCustomer = createAction({
  schema: exportCustomerSchema,
  auth: 'staff',
  audit: { entityType: 'User', action: 'EXPORT', entityId: (input) => input.userId },
  handler: async (input, ctx) => {
    const json = await exportCustomerJson(input.userId);
    ctx.audit.setAfter({ exportedAt: new Date().toISOString(), userId: input.userId });
    return { json };
  },
});

export const adminBlockCustomer = createAction({
  schema: blockCustomerSchema,
  auth: 'admin',
  audit: { entityType: 'User', action: 'UPDATE', entityId: (input) => input.userId },
  handler: async (input, ctx) => {
    const { before, after } = await blockUser(input.userId, input.isBlocked, input.reason);
    ctx.audit.setBefore(serializeForAudit({ ...before }));
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    return { isBlocked: after.isBlocked };
  },
});

export const adminScrubCustomer = createAction({
  schema: scrubCustomerSchema,
  auth: 'admin',
  audit: { entityType: 'User', action: 'DELETE', entityId: (input) => input.userId },
  handler: async (input, ctx) => {
    ctx.audit.setBefore({ userId: input.userId, scrubbedAt: null });
    await scrubUser(input.userId);
    ctx.audit.setAfter({ userId: input.userId, scrubbedAt: new Date().toISOString() });
    return { ok: true as const };
  },
});

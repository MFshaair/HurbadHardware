'use server';

import { createAction } from '@/lib/action';
import { serializeForAudit, statusChange } from '@/features/admin/audit';
import { setCouponActiveSchema, upsertCouponSchema } from './schemas';
import { setCouponActive, upsertCoupon } from './service';

export const adminUpsertCoupon = createAction({
  schema: upsertCouponSchema,
  auth: 'manager',
  audit: {
    entityType: 'Coupon',
    action: 'UPDATE',
    entityId: (_input, out: { id: string; code: string }) => out.id,
  },
  handler: async (input, ctx) => {
    const { before, after } = await upsertCoupon(input);
    if (before) {
      ctx.audit.setBefore(serializeForAudit({ ...before }));
    } else {
      ctx.audit.setAction('CREATE');
    }
    ctx.audit.setAfter(serializeForAudit({ ...after }));
    return { id: after.id, code: after.code };
  },
});

export const adminSetCouponActive = createAction({
  schema: setCouponActiveSchema,
  auth: 'manager',
  audit: { entityType: 'Coupon', action: 'STATUS_CHANGE', entityId: (input) => input.couponId },
  handler: async (input, ctx) => {
    const { before, after } = await setCouponActive(input.couponId, input.isActive);
    ctx.audit.setBefore({ isActive: before });
    ctx.audit.setAfter(statusChange(before ? 'ACTIVE' : 'INACTIVE', after ? 'ACTIVE' : 'INACTIVE', null));
    return { isActive: after };
  },
});

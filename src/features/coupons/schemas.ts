import { z } from 'zod';

export const upsertCouponSchema = z
  .object({
    id: z.cuid2().optional(),
    code: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and hyphens')
      .transform((v) => v.toUpperCase()),
    type: z.enum(['PERCENT', 'FIXED', 'FREE_SHIPPING']),
    valueBps: z.number().int().min(1).max(10_000).nullable(),
    valueUsdCents: z.number().int().min(1).max(10_000_000).nullable(),
    maxDiscountUsdCents: z.number().int().min(1).max(10_000_000).nullable(),
    minSubtotalUsdCents: z.number().int().min(0).max(10_000_000),
    firstOrderOnly: z.boolean(),
    perUserLimit: z.number().int().min(1).max(1000).nullable(),
    globalLimit: z.number().int().min(1).max(1_000_000).nullable(),
    startsAt: z.iso.datetime().nullable(),
    endsAt: z.iso.datetime().nullable(),
    isActive: z.boolean(),
    categoryIds: z.array(z.cuid2()).max(100),
    brandIds: z.array(z.cuid2()).max(100),
    productIds: z.array(z.cuid2()).max(200),
  })
  .superRefine((input, ctx) => {
    if (input.type === 'PERCENT' && input.valueBps === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['valueBps'],
        message: 'Percent coupons need a basis-point value',
      });
    }
    if (input.type === 'FIXED' && input.valueUsdCents === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['valueUsdCents'],
        message: 'Fixed coupons need an amount in USD cents',
      });
    }
    if (input.startsAt && input.endsAt && new Date(input.startsAt) >= new Date(input.endsAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The end date must be after the start date',
      });
    }
  });
export type UpsertCouponInput = z.infer<typeof upsertCouponSchema>;

export const setCouponActiveSchema = z.object({ couponId: z.cuid2(), isActive: z.boolean() });

export const adminListCouponsSchema = z.object({
  q: z.string().trim().max(40).optional(),
  active: z.enum(['1', '0']).optional(),
  page: z.number().int().min(1).default(1),
});
export type AdminListCouponsInput = z.infer<typeof adminListCouponsSchema>;

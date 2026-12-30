import { z } from 'zod';

export const upsertPromotionSchema = z
  .object({
    id: z.cuid2().optional(),
    name: z.string().trim().min(1).max(80),
    productId: z.cuid2().nullable(),
    variantId: z.cuid2().nullable(),
    promotionPriceUsdCents: z.number().int().min(1).max(100_000_000),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    badgeText: z.string().trim().max(30).nullable(),
  })
  .superRefine((input, ctx) => {
    if (!input.productId && !input.variantId) {
      ctx.addIssue({ code: 'custom', path: ['productId'], message: 'Pick a product or a single variant' });
    }
    if (new Date(input.startsAt) >= new Date(input.endsAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The end date must be after the start date',
      });
    }
  });
export type UpsertPromotionInput = z.infer<typeof upsertPromotionSchema>;

export const setPromotionStatusSchema = z.object({
  promotionId: z.cuid2(),
  status: z.enum(['SCHEDULED', 'ACTIVE', 'ENDED', 'DISABLED']),
});

export const adminListPromotionsSchema = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.enum(['SCHEDULED', 'ACTIVE', 'ENDED', 'DISABLED']).optional(),
  page: z.number().int().min(1).default(1),
});
export type AdminListPromotionsInput = z.infer<typeof adminListPromotionsSchema>;

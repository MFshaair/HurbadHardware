import { z } from 'zod';

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const upsertBannerSchema = z
  .object({
    id: z.cuid2().optional(),
    titleEn: z.string().trim().min(1).max(80),
    titleSo: z.string().trim().min(1).max(80),
    subtitleEn: z.string().trim().max(160).nullable(),
    subtitleSo: z.string().trim().max(160).nullable(),
    ctaLabelEn: z.string().trim().max(40).nullable(),
    ctaLabelSo: z.string().trim().max(40).nullable(),
    ctaHref: z.string().trim().max(300).nullable(),
    imageKey: z.string().trim().min(1).max(200),
    mobileImageKey: z.string().trim().max(200).nullable(),
    position: z.number().int().min(0).max(50),
    startsAt: z.iso.datetime().nullable(),
    endsAt: z.iso.datetime().nullable(),
    isActive: z.boolean(),
  })
  .superRefine((input, ctx) => {
    if (input.startsAt && input.endsAt && new Date(input.startsAt) >= new Date(input.endsAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The end date must be after the start date',
      });
    }
  });
export type UpsertBannerInput = z.infer<typeof upsertBannerSchema>;

export const upsertCollectionSchema = z.object({
  id: z.cuid2().optional(),
  slug,
  titleEn: z.string().trim().min(1).max(80),
  titleSo: z.string().trim().min(1).max(80),
  position: z.number().int().min(0).max(50),
  isActive: z.boolean(),
  productIds: z.array(z.cuid2()).max(60),
});
export type UpsertCollectionInput = z.infer<typeof upsertCollectionSchema>;

export const upsertContentPageSchema = z.object({
  id: z.cuid2().optional(),
  slug,
  titleEn: z.string().trim().min(1).max(120),
  titleSo: z.string().trim().min(1).max(120),
  bodyEn: z.string().trim().min(1).max(50_000),
  bodySo: z.string().trim().min(1).max(50_000),
  isPublished: z.boolean(),
});
export type UpsertContentPageInput = z.infer<typeof upsertContentPageSchema>;

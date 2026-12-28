import { z } from 'zod';
import { UPLOAD_CONTENT_TYPES, UPLOAD_MAX_BYTES, type UploadContentType } from '@/lib/storage/ports';

export { UPLOAD_CONTENT_TYPES, UPLOAD_MAX_BYTES };

export const EXTENSION: Record<UploadContentType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export const signUploadSchema = z
  .object({
    purpose: z.enum(['product', 'brand', 'banner', 'review']),
    contentType: z.string(),
    sizeBytes: z.number().int().positive(),
    productId: z.cuid2().optional(),
  })
  .refine((v) => v.purpose !== 'review' || v.productId !== undefined, {
    path: ['productId'],
    message: 'productId is required for review uploads',
  });

export const completeUploadSchema = z.object({
  productId: z.cuid2(),
  key: z.string().trim().min(1).max(200),
  alt: z.string().trim().max(200).optional(),
  variantId: z.cuid2().nullable().optional(),
  position: z.number().int().min(0).max(50).default(0),
});
export type CompleteUploadInput = z.infer<typeof completeUploadSchema>;

export const reorderMediaSchema = z.object({
  productId: z.cuid2(),
  order: z
    .array(z.object({ id: z.cuid2(), position: z.number().int().min(0).max(50) }))
    .min(1)
    .max(50),
});

export const deleteMediaSchema = z.object({ mediaId: z.cuid2() });

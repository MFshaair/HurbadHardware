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

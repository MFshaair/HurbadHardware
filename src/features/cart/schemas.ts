import { z } from 'zod';

export const MAX_QUANTITY = 50;

export const addToCartSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});

export const updateCartLineSchema = z.object({
  lineId: z.string().min(1),
  quantity: z.number().int().min(0).max(MAX_QUANTITY),
});

export const removeCartLineSchema = z.object({ lineId: z.string().min(1) });

export const applyCouponSchema = z.object({ code: z.string().trim().min(3).max(32) });

export const removeCouponSchema = z.object({});

export const setCartCurrencySchema = z.object({
  currency: z.enum(['USD', 'SOS', 'KES', 'ETB', 'DJF', 'UGX']),
});

export const captureCartContactSchema = z
  .object({
    phone: z.string().trim().min(7).max(20).optional(),
    email: z.email().trim().max(254).optional(),
  })
  .refine((v) => Boolean(v.phone) || Boolean(v.email), {
    message: 'Provide a phone number or an email address',
    path: ['phone'],
  });

export type AddToCartInput = z.infer<typeof addToCartSchema>;
export type SetCartCurrencyInput = z.infer<typeof setCartCurrencySchema>;

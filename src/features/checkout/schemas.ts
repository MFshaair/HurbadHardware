import { z } from 'zod';
import { isValidPhoneNumber } from 'libphonenumber-js/min';

const e164 = z
  .string()
  .trim()
  .min(6)
  .max(20)
  .refine((v) => isValidPhoneNumber(v), { message: 'PHONE_INVALID' });

export const addressInputSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: e164,
  country: z.enum(['SO', 'KE', 'ET', 'DJ', 'UG']),
  city: z.string().trim().min(1).max(80),
  district: z
    .string()
    .trim()
    .max(80)
    .nullish()
    .transform((v) => v ?? null),
  street: z
    .string()
    .trim()
    .max(160)
    .nullish()
    .transform((v) => v ?? null),
  landmark: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => v ?? null),
  directions: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v ?? null),
  saveToAddressBook: z.boolean().optional(),
});

export const saveCheckoutContactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: e164,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  whatsappOptIn: z.boolean(),
});

export const saveCheckoutDeliverySchema = z.discriminatedUnion('fulfilmentType', [
  z
    .object({
      fulfilmentType: z.literal('DELIVERY'),
      addressId: z.cuid2().optional(),
      address: addressInputSchema.optional(),
    })
    .refine((v) => v.addressId !== undefined || v.address !== undefined, {
      message: 'ADDRESS_INVALID',
      path: ['address'],
    }),
  z.object({ fulfilmentType: z.literal('PICKUP'), pickupWarehouseId: z.cuid2() }),
]);

export const saveCheckoutPaymentSchema = z.object({
  paymentMethod: z.enum(['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD']),
  loyaltyPointsToRedeem: z.number().int().min(0).max(10_000_000).optional(),
  notes: z.string().trim().max(500).optional(),
});

// RECONCILIATION I6: BotID (src/lib/human.ts's verifyHuman) runs invisibly, server-side, with no
// client token — so placeOrder has nothing to verify beyond the payer's phone.
export const placeOrderSchema = z.object({
  payerPhone: z.string().trim().max(20).optional(),
});

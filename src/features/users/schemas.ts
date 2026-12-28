import { z } from 'zod';
import { addressInputSchema } from '@/features/checkout/schemas';

export const requestAccountDeletionSchema = z.object({ confirm: z.literal(true) });

// `addressInputSchema`'s `phone` already requires valid E.164 (checked via libphonenumber-js) —
// the real PhoneInput component normalises to E.164 client-side before submit, same as checkout's
// own AddressForm, so there is no separate server-side normalisation step for the address book.
export const upsertAddressSchema = addressInputSchema.omit({ saveToAddressBook: true }).extend({
  id: z.cuid2().optional(),
  label: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((v) => v ?? null),
  isDefault: z.boolean().optional(),
});

export const addressIdSchema = z.object({ id: z.cuid2() });
export const listAddressesSchema = z.object({});

// `.strict()` is what stops a client sneaking `phone` in with the rest of the profile — phone
// changes go through requestPhoneChange/confirmPhoneChange so they get OTP re-verification.
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    email: z.email().trim().max(200).optional(),
    locale: z.enum(['en', 'so']).optional(),
    currency: z.enum(['USD', 'SOS', 'KES', 'ETB', 'DJF', 'UGX']).optional(),
    preferredChannel: z.enum(['WHATSAPP', 'SMS', 'EMAIL']).optional(),
    whatsappOptIn: z.boolean().optional(),
    smsOptIn: z.boolean().optional(),
    emailOptIn: z.boolean().optional(),
  })
  .strict();

export const requestPhoneChangeSchema = z.object({ phone: z.string().trim().min(6).max(20) });
export const confirmPhoneChangeSchema = requestPhoneChangeSchema.extend({
  code: z.string().trim().length(6),
});

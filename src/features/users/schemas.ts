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

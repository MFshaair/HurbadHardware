import { isValidPhoneNumber } from 'libphonenumber-js/min';
import { z } from 'zod';

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .refine((v) => isValidPhoneNumber(v), { message: 'PHONE_INVALID' }),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()).optional(),
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(2000),
});

export type ContactInput = z.infer<typeof contactSchema>;

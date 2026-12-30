import { z } from 'zod';
import { CountryCode, CurrencyCode, PaymentMethod, Role } from '@prisma/client';

export const storeSettingsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  supportWhatsapp: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/, 'Use E.164 format, e.g. +252611234567'),
  supportEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  announcementEn: z.string().trim().max(160).nullable(),
  announcementSo: z.string().trim().max(160).nullable(),
});
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;

export const updateExchangeRateSchema = z.object({
  currency: z.enum(CurrencyCode),
  rate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,8})?$/, 'Use a decimal with up to 8 places'),
  override: z.boolean(),
});
export type UpdateExchangeRateInput = z.infer<typeof updateExchangeRateSchema>;

export const upsertDeliveryZoneSchema = z
  .object({
    id: z.cuid2().optional(),
    country: z.enum(CountryCode),
    city: z.string().trim().min(1).max(60),
    nameEn: z.string().trim().min(1).max(60),
    nameSo: z.string().trim().min(1).max(60),
    feeUsdCents: z.number().int().min(0).max(1_000_000),
    freeShippingThresholdUsdCents: z.number().int().min(0).max(100_000_000).nullable(),
    codEnabled: z.boolean(),
    etaMinDays: z.number().int().min(0).max(60),
    etaMaxDays: z.number().int().min(0).max(60),
    isActive: z.boolean(),
  })
  .refine((i) => i.etaMaxDays >= i.etaMinDays, {
    path: ['etaMaxDays'],
    message: 'Maximum ETA must be at least the minimum',
  });
export type UpsertDeliveryZoneInput = z.infer<typeof upsertDeliveryZoneSchema>;

export const upsertWarehouseSchema = z.object({
  id: z.cuid2().optional(),
  code: z.string().trim().min(2).max(8).toUpperCase(),
  name: z.string().trim().min(1).max(60),
  country: z.enum(CountryCode),
  city: z.string().trim().min(1).max(60),
  isActive: z.boolean(),
  isPickupLocation: z.boolean(),
  pickupAddress: z.string().trim().max(200).nullable(),
  pickupHours: z.string().trim().max(120).nullable(),
});
export type UpsertWarehouseInput = z.infer<typeof upsertWarehouseSchema>;

export const updatePaymentMethodConfigSchema = z.object({
  method: z.enum(PaymentMethod),
  enabled: z.boolean(),
  countries: z.array(z.enum(CountryCode)).min(0).max(5),
  currencies: z.array(z.enum(CurrencyCode)).min(0).max(6),
  displayNameEn: z.string().trim().min(1).max(40),
  displayNameSo: z.string().trim().min(1).max(40),
  instructionsEn: z.string().trim().max(500).nullable(),
  instructionsSo: z.string().trim().max(500).nullable(),
  position: z.number().int().min(0).max(50),
  minUsdCents: z.number().int().min(0).max(100_000_000).nullable(),
  maxUsdCents: z.number().int().min(0).max(100_000_000).nullable(),
});
export type UpdatePaymentMethodConfigInput = z.infer<typeof updatePaymentMethodConfigSchema>;

export const upsertStaffUserSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: z.enum(['STAFF', 'MANAGER', 'ADMIN']),
});
export type UpsertStaffUserInput = z.infer<typeof upsertStaffUserSchema>;

export const setUserRoleSchema = z.object({ userId: z.cuid2(), role: z.enum(Role) });
export type SetUserRoleInput = z.infer<typeof setUserRoleSchema>;

export const refreshRatesNowSchema = z.object({});

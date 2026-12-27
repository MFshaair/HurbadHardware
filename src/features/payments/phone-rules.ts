import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import type { PaymentMethod } from '@prisma/client';
import { AppError } from '@/lib/errors';

/** 07 §4 — accepted prefixes after the leading '+'. */
export const METHOD_PHONE_PREFIXES: Partial<Record<PaymentMethod, readonly string[]>> = {
  EVC_PLUS: ['25261', '25262', '25263', '25268', '25269'],
  EDAHAB: ['25265', '25266'],
  MPESA: ['2547', '2541'],
  TELEBIRR: ['2519', '2517'],
};

const PHONE_REQUIRED: readonly PaymentMethod[] = ['EVC_PLUS', 'EDAHAB', 'MPESA'];

export function requiresPayerPhone(method: PaymentMethod): boolean {
  return PHONE_REQUIRED.includes(method);
}

export function toProviderMsisdn(e164: string): string {
  return e164.replace(/\D/g, '');
}

export function maskPhone(e164: string): string {
  if (e164.length < 8) return '****';
  return `${e164.slice(0, 5)}****${e164.slice(-3)}`;
}

/**
 * Normalises the payer phone and enforces the per-method prefix table.
 * Returns '' when the method does not use a payer phone and none was supplied.
 */
export function assertPayerPhoneForMethod(method: PaymentMethod, payerPhone: string | undefined): string {
  const raw = payerPhone?.trim() ?? '';
  if (raw === '') {
    if (requiresPayerPhone(method)) {
      throw new AppError(
        'PAYMENT_PHONE_INVALID_FOR_METHOD',
        'A payer phone number is required for this payment method',
        { method },
        400,
      );
    }
    return '';
  }
  const parsed = parsePhoneNumberFromString(raw.startsWith('+') ? raw : `+${raw.replace(/\D/g, '')}`);
  if (!parsed?.isValid()) {
    throw new AppError('PAYMENT_PHONE_INVALID_FOR_METHOD', 'Phone number is not valid', { method }, 400);
  }
  const e164 = parsed.number;
  const prefixes = METHOD_PHONE_PREFIXES[method];
  if (prefixes && !prefixes.some((p) => e164.startsWith(`+${p}`))) {
    throw new AppError(
      'PAYMENT_PHONE_INVALID_FOR_METHOD',
      'Phone number does not belong to this payment method',
      { method, accepted: prefixes },
      400,
    );
  }
  return e164;
}

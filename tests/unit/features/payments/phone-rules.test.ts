import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import {
  METHOD_PHONE_PREFIXES,
  assertPayerPhoneForMethod,
  maskPhone,
  requiresPayerPhone,
  toProviderMsisdn,
} from '@/features/payments/phone-rules';

describe('phone rules (07 §4)', () => {
  it('encodes exactly the prefixes from the spec table', () => {
    expect(METHOD_PHONE_PREFIXES).toEqual({
      EVC_PLUS: ['25261', '25262', '25263', '25268', '25269'],
      EDAHAB: ['25265', '25266'],
      MPESA: ['2547', '2541'],
      TELEBIRR: ['2519', '2517'],
    });
  });

  it('requires a payer phone only for mobile money', () => {
    expect(requiresPayerPhone('EVC_PLUS')).toBe(true);
    expect(requiresPayerPhone('EDAHAB')).toBe(true);
    expect(requiresPayerPhone('MPESA')).toBe(true);
    expect(requiresPayerPhone('TELEBIRR')).toBe(false);
    expect(requiresPayerPhone('CARD')).toBe(false);
    expect(requiresPayerPhone('COD')).toBe(false);
  });

  it('accepts a valid number per method and returns E.164', () => {
    expect(assertPayerPhoneForMethod('EVC_PLUS', '+252612345678')).toBe('+252612345678');
    expect(assertPayerPhoneForMethod('EVC_PLUS', '252 61 234 5678')).toBe('+252612345678');
    expect(assertPayerPhoneForMethod('EDAHAB', '+252652345678')).toBe('+252652345678');
    expect(assertPayerPhoneForMethod('MPESA', '+254712345678')).toBe('+254712345678');
  });

  it('rejects a number whose prefix belongs to another method', () => {
    const err = ((): unknown => {
      try {
        return assertPayerPhoneForMethod('EDAHAB', '+252612345678');
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('PAYMENT_PHONE_INVALID_FOR_METHOD');
    expect(() => assertPayerPhoneForMethod('MPESA', '+252612345678')).toThrow(AppError);
  });

  it('rejects a missing phone for a method that needs one, and ignores it for CARD/COD', () => {
    expect(() => assertPayerPhoneForMethod('MPESA', undefined)).toThrow(AppError);
    expect(assertPayerPhoneForMethod('CARD', undefined)).toBe('');
    expect(assertPayerPhoneForMethod('COD', '+252612345678')).toBe('+252612345678');
  });

  it('formats for providers and masks for logs', () => {
    expect(toProviderMsisdn('+254712345678')).toBe('254712345678');
    expect(maskPhone('+252612345678')).toBe('+2526****678');
  });
});

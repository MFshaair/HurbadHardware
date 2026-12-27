import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import so from '../../../messages/so.json';

const flat = (obj: Record<string, unknown>, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === 'object'
      ? flat(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );

describe('checkout, payment and order namespaces', () => {
  it('exist in both locales with identical key sets', () => {
    for (const ns of ['checkout', 'payment', 'order'] as const) {
      expect(en[ns]).toBeDefined();
      expect(so[ns]).toBeDefined();
      expect(flat(so[ns] as Record<string, unknown>).sort()).toEqual(
        flat(en[ns] as Record<string, unknown>).sort(),
      );
    }
  });

  it('has no untranslated Somali values (so must differ from en except for brand and method names)', () => {
    const allowSame = new Set([
      'payment.methods.CARD',
      'payment.methods.MPESA',
      'payment.methods.TELEBIRR',
      'payment.methods.EVC_PLUS',
      'payment.methods.EDAHAB',
      'checkout.brand',
    ]);
    for (const ns of ['checkout', 'payment', 'order'] as const) {
      for (const key of flat(en[ns])) {
        const path = `${ns}.${key}`;
        if (allowSame.has(path)) continue;
        const get = (o: unknown) =>
          key.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)[k], o);
        expect(String(get(so[ns])), path).not.toBe(String(get(en[ns])));
      }
    }
  });

  it('keeps the ICU placeholders identical between locales', () => {
    const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
    for (const ns of ['checkout', 'payment', 'order'] as const) {
      for (const key of flat(en[ns])) {
        const get = (o: unknown) =>
          String(key.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)[k], o));
        expect(placeholders(get(so[ns])), `${ns}.${key}`).toEqual(placeholders(get(en[ns])));
      }
    }
  });
});

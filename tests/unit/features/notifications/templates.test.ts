import { describe, it, expect } from 'vitest';
import { NotificationTemplateKey } from '@prisma/client';
import {
  TEMPLATES,
  renderSms,
  whatsappContentSid,
  whatsappVariables,
} from '@/features/notifications/templates';

const GSM_LIMIT = 306;

describe('TEMPLATES registry', () => {
  it('has an entry for every NotificationTemplateKey', () => {
    for (const key of Object.values(NotificationTemplateKey)) expect(TEMPLATES[key]).toBeDefined();
  });

  it('declares vars exactly as 06-notifications §3', () => {
    expect(TEMPLATES.ORDER_CONFIRMED.vars).toEqual(['orderNumber', 'name', 'total', 'trackUrl']);
    expect(TEMPLATES.PAYMENT_RECEIVED.vars).toEqual(['orderNumber', 'amount', 'method', 'reference']);
    expect(TEMPLATES.ORDER_SHIPPED.vars).toEqual(['orderNumber', 'carrier', 'trackingNumber', 'trackUrl']);
    expect(TEMPLATES.CART_ABANDONED.vars).toEqual(['name', 'itemCount', 'cartUrl']);
    expect(TEMPLATES.MAGIC_LINK.whatsapp).toBeNull();
    expect(TEMPLATES.OTP.email).toBeNull();
    expect(TEMPLATES.ACCOUNT_DELETION_SCHEDULED.whatsapp).toBeNull();
  });

  it('renders SMS bodies in both locales within 2 GSM segments', () => {
    const sample: Record<string, string | number> = {
      code: '123456',
      orderNumber: 'HH-260910-ABCDE',
      name: 'Cabdi',
      total: '$1,299.00',
      trackUrl: 'https://hurbad.example/en/track',
      amount: '$1,299.00',
      method: 'EVC Plus',
      reference: 'TX123',
      retryUrl: 'https://hurbad.example/en/checkout/pay/x',
      carrier: 'DHL',
      trackingNumber: 'DHL123',
      supportWhatsapp: '+252612345678',
      reviewUrl: 'https://hurbad.example/en/p/x#write-review',
      reason: 'Customer request',
      productName: 'Samsung Galaxy S25',
      productUrl: 'https://hurbad.example/en/p/x',
      itemCount: 2,
      cartUrl: 'https://hurbad.example/en/cart',
      url: 'https://hurbad.example/auth',
      date: '10 Oct 2026',
    };
    for (const key of Object.values(NotificationTemplateKey)) {
      for (const locale of ['en', 'so'] as const) {
        const body = renderSms(key, sample, locale);
        expect(body.length, `${key}/${locale}`).toBeGreaterThan(0);
        expect(body.length, `${key}/${locale}`).toBeLessThanOrEqual(GSM_LIMIT);
        expect(body).not.toMatch(/\{[a-zA-Z]+\}/);
      }
    }
    expect(renderSms('OTP', sample, 'so')).toContain('123456');
  });

  it('maps WhatsApp variables positionally per variableOrder', () => {
    expect(
      whatsappVariables('ORDER_CONFIRMED', {
        orderNumber: 'HH-1',
        name: 'Cabdi',
        total: '$5',
        trackUrl: 'u',
      }),
    ).toEqual({ '1': 'HH-1', '2': 'Cabdi', '3': '$5', '4': 'u' });
  });

  it('reads the content SID for the locale from the JSON env var, null when unset', () => {
    process.env.TWILIO_TPL_ORDER_SHIPPED = JSON.stringify({ en: 'HXen', so: 'HXso' });
    expect(whatsappContentSid('ORDER_SHIPPED', 'so')).toBe('HXso');
    process.env.TWILIO_TPL_ORDER_SHIPPED = '{}';
    expect(whatsappContentSid('ORDER_SHIPPED', 'so')).toBeNull();
    expect(whatsappContentSid('MAGIC_LINK', 'en')).toBeNull();
  });
});

import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/env', () => ({
  env: { SUPPORT_WHATSAPP_E164: '+252 61 234 5678', NEXT_PUBLIC_APP_URL: 'https://hurbad.example' },
}));
import { buildWhatsAppLink } from '@/features/notifications/whatsapp-link';

describe('buildWhatsAppLink', () => {
  it('uses only the digits of the support number', () => {
    expect(buildWhatsAppLink({ locale: 'en' })).toMatch(/^https:\/\/wa\.me\/252612345678\?text=/);
  });

  it('encodes the English product question', () => {
    const url = new URL(
      buildWhatsAppLink({
        locale: 'en',
        product: { name: 'Galaxy S25', url: 'https://hurbad.example/en/p/galaxy-s25' },
      }),
    );
    expect(url.searchParams.get('text')).toBe(
      'Hi Hurbad Hardware, I have a question about Galaxy S25 (https://hurbad.example/en/p/galaxy-s25)',
    );
  });

  it('encodes the Somali product question', () => {
    const url = new URL(
      buildWhatsAppLink({
        locale: 'so',
        product: { name: 'Galaxy S25', url: 'https://hurbad.example/so/p/galaxy-s25' },
      }),
    );
    expect(url.searchParams.get('text')).toBe(
      "Salaan Hurbad Hardware, su'aal ayaan ka qabaa Galaxy S25 (https://hurbad.example/so/p/galaxy-s25)",
    );
  });

  it('encodes an order question', () => {
    const url = new URL(buildWhatsAppLink({ locale: 'en', order: { orderNumber: 'HH-260910-ABCDE' } }));
    expect(url.searchParams.get('text')).toContain('HH-260910-ABCDE');
  });
});

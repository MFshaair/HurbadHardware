import type { Locale } from '@prisma/client';
import { env } from '@/lib/env';

const TEXT = {
  en: {
    general: 'Hi Hurbad Hardware, I have a question.',
    product: (name: string, url: string) => `Hi Hurbad Hardware, I have a question about ${name} (${url})`,
    order: (orderNumber: string) => `Hi Hurbad Hardware, I have a question about order ${orderNumber}`,
  },
  so: {
    general: "Salaan Hurbad Hardware, su'aal ayaan qabaa.",
    product: (name: string, url: string) => `Salaan Hurbad Hardware, su'aal ayaan ka qabaa ${name} (${url})`,
    order: (orderNumber: string) => `Salaan Hurbad Hardware, su'aal ayaan ka qabaa dalabka ${orderNumber}`,
  },
} as const;

/**
 * 06 §7: a locale-aware "ask us about this product/order" deep link, distinct from the general
 * support FAB (src/components/layout/whatsapp-fab.tsx, built in an earlier phase, already
 * mounted and already hidden on checkout) — that one carries only the support phone number, with
 * no product/order context in the pre-filled message.
 */
export function buildWhatsAppLink(input: {
  locale: Locale;
  product?: { name: string; url: string };
  order?: { orderNumber: string };
}): string {
  const t = TEXT[input.locale];
  const text = input.product
    ? t.product(input.product.name, input.product.url)
    : input.order
      ? t.order(input.order.orderNumber)
      : t.general;
  const digits = env.SUPPORT_WHATSAPP_E164.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

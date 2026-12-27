import { describe, it, expect } from 'vitest';
import { render } from '@react-email/render';
import { NotificationTemplateKey } from '@prisma/client';
import { TEMPLATES } from '@/features/notifications/templates';
import OrderConfirmedEmail from '../../../emails/order-confirmed';

const vars = {
  orderNumber: 'HH-260910-ABCDE',
  name: 'Cabdi',
  total: '$1,299.00',
  trackUrl: 'https://hurbad.example/en/track',
  amount: '$1,299.00',
  method: 'EVC Plus',
  reference: 'TX1',
  retryUrl: 'https://hurbad.example/retry',
  carrier: 'DHL',
  trackingNumber: 'DHL1',
  supportWhatsapp: '+252612345678',
  reviewUrl: 'https://hurbad.example/review',
  reason: 'Customer request',
  productName: 'Galaxy S25',
  productUrl: 'https://hurbad.example/p',
  itemCount: 2,
  cartUrl: 'https://hurbad.example/cart',
  url: 'https://hurbad.example/auth',
  date: '10 Oct 2026',
};

describe('email templates', () => {
  it('order-confirmed renders items table, totals and track link in both locales', async () => {
    for (const locale of ['en', 'so'] as const) {
      const html = await render(
        <OrderConfirmedEmail
          {...vars}
          locale={locale}
          items={[
            { name: 'Galaxy S25', variantLabel: 'Black / 256 GB', quantity: 1, lineTotal: '$1,299.00' },
          ]}
        />,
      );
      expect(html).toContain('HH-260910-ABCDE');
      expect(html).toContain('Black / 256 GB');
      expect(html).toContain('https://hurbad.example/en/track');
      expect(html).toContain(locale === 'so' ? 'Mahadsanid' : 'Thank you');
    }
  });

  it('every template with an email component renders without throwing and includes the brand', async () => {
    for (const key of Object.values(NotificationTemplateKey)) {
      const def = TEMPLATES[key].email;
      if (!def) continue;
      const Component = def.component;
      const html = await render(<Component {...vars} locale="en" />);
      expect(html, key).toContain('Hurbad Hardware');
      expect(def.subject(vars, 'so').length).toBeGreaterThan(3);
    }
  });
});

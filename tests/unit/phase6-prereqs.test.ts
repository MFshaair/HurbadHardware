import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const required = [
  'src/lib/env.ts',
  'src/lib/action.ts',
  'src/lib/errors.ts',
  'src/lib/ratelimit.ts',
  'src/lib/providers.ts',
  'src/lib/auth.ts',
  'src/lib/logger.ts',
  'src/features/catalog/index.ts',
  'src/features/catalog/dto.ts',
  'src/features/checkout/index.ts',
  'src/features/cart/index.ts',
  'src/components/catalog/product-card.tsx',
  'src/components/cart/add-to-cart-button.tsx',
  'src/components/ui/markdown.tsx',
  'src/components/forms/bot-id-client.tsx',
  'src/features/notifications/channels/email.ts',
  'src/features/auth/actions.ts',
  'src/features/reviews/actions.ts',
  'src/features/orders/actions.ts',
  'src/features/stock-alerts/actions.ts',
  'src/components/layout/header.tsx',
  'src/app/[locale]/(product)/p/[slug]/page.tsx',
  'src/components/layout/store-context.tsx',
  'tests/fixtures/factories.ts',
  'tests/integration/truncate.ts',
  'tests/e2e/helpers/auth.ts',
];

describe('phase 6 prerequisites', () => {
  it.each(required)('%s exists', (file) => {
    expect(existsSync(resolve(root, file))).toBe(true);
  });

  it('catalog index exports the queries the assistant tools need', async () => {
    const catalog = await import('@/features/catalog');
    for (const name of ['getProductCards', 'getProductBySlug', 'getCompareData', 'getCategoryByPath']) {
      expect(typeof (catalog as Record<string, unknown>)[name]).toBe('function');
    }
  });

  it('checkout index exports listDeliveryZones', async () => {
    const checkout = await import('@/features/checkout');
    expect(typeof (checkout as Record<string, unknown>).listDeliveryZones).toBe('function');
  });
});

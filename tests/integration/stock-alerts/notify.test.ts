import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';
import { fakeMessages, resetFakeMessages } from '../../fakes/fake-channel';
import { notifyBackInStock } from '@/features/stock-alerts';

async function productWithVariant() {
  const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  return { product, variantId: variant.id };
}

describe('notifyBackInStock', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('messages every un-notified subscriber once and stamps notifiedAt', async () => {
    const { product, variantId } = await productWithVariant();
    const user = await createUser({ phone: '+252612345678', whatsappOptIn: true, locale: 'so' });
    await db.stockAlert.createMany({
      data: [
        { variantId, userId: user.id, locale: 'so' },
        { variantId, email: 'guest@example.com', locale: 'en' },
        { variantId, phone: '+254712345678', locale: 'en', notifiedAt: new Date() }, // already notified
      ],
    });

    expect(await notifyBackInStock(variantId)).toEqual({ notified: 2 });
    expect(fakeMessages()).toHaveLength(2);
    expect(fakeMessages().every((m) => m.templateKey === 'BACK_IN_STOCK')).toBe(true);
    expect(fakeMessages()[0]!.vars.productName).toBe(product.name);
    expect(String(fakeMessages()[0]!.vars.productUrl)).toContain(`/so/p/${product.slug}`);
    expect(await db.stockAlert.count({ where: { variantId, notifiedAt: null } })).toBe(0);
  });

  it('is a no-op when nobody is waiting', async () => {
    const { variantId } = await productWithVariant();
    expect(await notifyBackInStock(variantId)).toEqual({ notified: 0 });
    expect(fakeMessages()).toHaveLength(0);
  });

  it('does not re-send after a second restock event', async () => {
    const { variantId } = await productWithVariant();
    await db.stockAlert.create({ data: { variantId, email: 'a@b.co', locale: 'en' } });
    await notifyBackInStock(variantId);
    await notifyBackInStock(variantId);
    expect(fakeMessages()).toHaveLength(1);
  });
});

import { describe, it, expect } from 'vitest';
import { emptyCartDTO, toPricingLines } from '@/features/cart/dto';
import type { CartAggregate } from '@/features/cart/dto';

const NOW = new Date('2026-09-10T12:00:00Z');

function aggregate(): CartAggregate {
  return {
    id: 'cart1',
    token: 't',
    userId: null,
    status: 'ACTIVE',
    currency: 'USD',
    couponId: null,
    contactPhone: null,
    contactEmail: null,
    reminderSentAt: null,
    lastActivityAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    coupon: null,
    items: [
      {
        id: 'l1',
        cartId: 'cart1',
        variantId: 'v1',
        quantity: 2,
        unitPriceUsdCentsSeen: 100_000,
        createdAt: NOW,
        updatedAt: NOW,
        variant: {
          id: 'v1',
          productId: 'p1',
          sku: 'SKU-1',
          options: [{ key: 'color', value: 'black', label: { en: 'Black', so: 'Madow' } }],
          optionsKey: 'color=black',
          priceUsdCents: 100_000,
          compareAtUsdCents: null,
          costUsdCents: null,
          barcode: null,
          weightGrams: null,
          isDefault: true,
          isActive: true,
          position: 0,
          lowStockThreshold: 3,
          createdAt: NOW,
          updatedAt: NOW,
          media: [],
          promotions: [],
          product: {
            id: 'p1',
            slug: 'phone-x',
            name: 'Phone X',
            categoryId: 'c1',
            brandId: 'b1',
            status: 'ACTIVE',
            deletedAt: null,
            category: { id: 'c1', path: 'smartphones' },
            promotions: [],
            translations: [],
            media: [],
          },
        },
      },
    ],
  } as unknown as CartAggregate;
}

describe('toPricingLines', () => {
  it('maps cart items to engine lines with category path and brand', () => {
    const lines = toPricingLines(aggregate(), NOW);
    expect(lines).toEqual([
      {
        lineId: 'l1',
        variantId: 'v1',
        productId: 'p1',
        categoryId: 'c1',
        categoryPath: 'smartphones',
        brandId: 'b1',
        quantity: 2,
        priceUsdCents: 100_000,
        compareAtUsdCents: null,
      },
    ]);
  });
});

describe('emptyCartDTO', () => {
  it('is a zeroed cart in the requested currency', () => {
    const dto = emptyCartDTO('KES');
    expect(dto.lines).toEqual([]);
    expect(dto.itemCount).toBe(0);
    expect(dto.totals.total).toEqual({ amount: 0, currency: 'KES' });
    expect(dto.totals.currency).toBe('KES');
    expect(dto.totals.couponCode).toBeNull();
    expect(dto.warnings).toEqual([]);
  });
});

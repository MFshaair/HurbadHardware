import { describe, expect, it } from 'vitest';
import { extractJsonLdBlocks, validateProductPageJsonLd } from '@/lib/seo/jsonld-validate';

const product = {
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: 'Tecno Spark 30 5G',
  image: ['https://media.example.com/products/p1/abc.webp'],
  description: 'Fast 5G phone',
  sku: 'TS30-8-128',
  brand: { '@type': 'Brand', name: 'Tecno' },
  offers: {
    '@type': 'Offer',
    url: 'https://example.com/en/p/tecno-spark-30-5g',
    priceCurrency: 'USD',
    price: '249.00',
    availability: 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
  },
};
const breadcrumbs = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Smartphones', item: 'https://example.com/en/c/smartphones' },
  ],
};
const organization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Hurbad Hardware',
  url: 'https://example.com',
  logo: 'https://example.com/icons/icon-512.png',
};

describe('validateProductPageJsonLd', () => {
  it('accepts a complete product page', () => {
    expect(validateProductPageJsonLd([product, breadcrumbs, organization])).toEqual([]);
  });

  it('requires all three block types', () => {
    const issues = validateProductPageJsonLd([product]);
    expect(issues.map((i) => i.type)).toEqual(expect.arrayContaining(['BreadcrumbList', 'Organization']));
  });

  it('reports a missing offer price', () => {
    const bad = { ...product, offers: { ...product.offers, price: undefined } };
    const issues = validateProductPageJsonLd([bad, breadcrumbs, organization]);
    expect(issues).toContainEqual({ block: 0, type: 'Product', path: 'offers.price', message: 'required' });
  });

  it('rejects a non-schema.org availability url', () => {
    const bad = { ...product, offers: { ...product.offers, availability: 'InStock' } };
    const issues = validateProductPageJsonLd([bad, breadcrumbs, organization]);
    expect(issues[0]?.path).toBe('offers.availability');
  });

  it('rejects a price that is not a decimal string', () => {
    const bad = { ...product, offers: { ...product.offers, price: 24900 } };
    expect(validateProductPageJsonLd([bad, breadcrumbs, organization])[0]?.path).toBe('offers.price');
  });

  it('requires at least one breadcrumb list item with a position', () => {
    const bad = { ...breadcrumbs, itemListElement: [] };
    expect(validateProductPageJsonLd([product, bad, organization])[0]?.path).toBe('itemListElement');
  });

  it('extracts every ld+json script from html and ignores broken json', () => {
    const html = `<html><head>
      <script type="application/ld+json">${JSON.stringify(product)}</script>
      <script type="application/ld+json">{not json}</script>
      <script type="application/json">{"x":1}</script>
    </head></html>`;
    const blocks = extractJsonLdBlocks(html);
    expect(blocks).toHaveLength(1);
    expect((blocks[0] as { name: string }).name).toBe('Tecno Spark 30 5G');
  });
});

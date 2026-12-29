import { describe, expect, it } from 'vitest';
import { PRODUCT_CONTEXT_MARKER, buildSystemPrompt } from '@/features/assistant/prompt';

const base = { locale: 'en', currency: 'USD', country: 'SO' } as const;

describe('buildSystemPrompt', () => {
  it('is deterministic for the same context', () => {
    expect(buildSystemPrompt(base)).toBe(buildSystemPrompt(base));
  });

  it('names the store, the five countries and the support channel', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain('Hurbad Hardware');
    expect(p).toContain('Somalia, Kenya, Ethiopia, Djibouti and Uganda');
    expect(p).toContain('WhatsApp');
  });

  it('forbids stating prices, stock or delivery facts that did not come from a tool', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain(
      'NEVER state a price, a discount, a stock level, a delivery fee or an ETA that did not come from a tool result in this conversation.',
    );
    expect(p).toContain('If you do not have a tool result for it, call the tool.');
    expect(p).toContain('Never invent a product, a slug, a specification or a warranty length.');
  });

  it('instructs the model to answer in the customer locale', () => {
    expect(buildSystemPrompt(base)).toContain('Answer in English');
    expect(buildSystemPrompt({ ...base, locale: 'so' })).toContain('Answer in Somali (Latin script)');
    expect(buildSystemPrompt({ ...base, locale: 'so' })).toContain('Qiimaha');
  });

  it('states the display currency and country', () => {
    const p = buildSystemPrompt({ locale: 'en', currency: 'KES', country: 'KE' });
    expect(p).toContain('display currency is KES');
    expect(p).toContain('customer country is KE');
  });

  it('lists the general-mode tools when there is no product context', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain('search_products');
    expect(p).toContain('get_category_tree');
    expect(p).not.toContain(PRODUCT_CONTEXT_MARKER);
  });

  it('adds the product context block and drops search_products in product mode', () => {
    const p = buildSystemPrompt({ ...base, productSlug: 'tecno-spark-30-5g' });
    expect(p).toContain(`${PRODUCT_CONTEXT_MARKER}tecno-spark-30-5g`);
    expect(p).toContain('Call get_product with that slug before answering the first question');
    expect(p).not.toContain('search_products');
  });

  it('sets the markdown and product-card rules', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain('Reply in short GitHub-flavoured Markdown');
    expect(p).toContain('Do not paste image URLs or raw JSON');
    expect(p).toContain('at most 3 products');
  });

  it('refuses out-of-scope topics and never asks for credentials', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain('Never ask for or accept a card number, a PIN, an OTP code or a password.');
    expect(p).toContain(
      'politely say that you only help with Hurbad Hardware products, delivery, warranty and orders',
    );
  });
});

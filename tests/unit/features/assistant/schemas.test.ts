import { describe, expect, it } from 'vitest';
import { chatRequestSchema } from '@/features/assistant/schemas';

describe('chatRequestSchema', () => {
  it('accepts a bare message', () => {
    expect(chatRequestSchema.parse({ message: 'hello' })).toEqual({ message: 'hello' });
  });

  it('trims the message and rejects an empty one', () => {
    expect(chatRequestSchema.parse({ message: '  hi  ' }).message).toBe('hi');
    expect(chatRequestSchema.safeParse({ message: '   ' }).success).toBe(false);
  });

  it('rejects a message over 1000 characters', () => {
    expect(chatRequestSchema.safeParse({ message: 'a'.repeat(1001) }).success).toBe(false);
  });

  it('accepts conversationId and a product slug context', () => {
    const parsed = chatRequestSchema.parse({
      conversationId: 'clw123',
      message: 'x',
      context: { productSlug: 'tecno-spark-30-5g' },
    });
    expect(parsed.context?.productSlug).toBe('tecno-spark-30-5g');
  });

  it('rejects a malformed product slug', () => {
    expect(
      chatRequestSchema.safeParse({ message: 'x', context: { productSlug: 'Not A Slug' } }).success,
    ).toBe(false);
  });
});

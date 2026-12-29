import { describe, expect, it } from 'vitest';
import { formatSse } from '@/lib/sse';

describe('formatSse', () => {
  it('encodes an event name and a JSON payload', () => {
    expect(formatSse('done', { conversationId: 'c1' })).toBe(
      'event: done\ndata: {"conversationId":"c1"}\n\n',
    );
  });

  it('keeps newlines inside the payload safe by JSON-encoding them', () => {
    expect(formatSse('text-delta', { text: 'a\nb' })).toBe('event: text-delta\ndata: {"text":"a\\nb"}\n\n');
  });
});

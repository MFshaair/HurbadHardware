import { describe, expect, it } from 'vitest';
import { FakeLlmClient } from '@tests/fakes/fake-llm';
import { drain } from '../helpers/drain';

describe('FakeLlmClient default behaviour', () => {
  it('calls search_products for a product-finding question', async () => {
    const llm = new FakeLlmClient();
    const events = await drain(
      llm.stream({
        system: '',
        messages: [{ role: 'user', content: 'best phone under $300 with 5G' }],
        tools: [{ name: 'search_products', description: '', input_schema: { type: 'object' } }],
        toolChoice: 'auto',
      }),
    );
    const end = events.find((e) => e.type === 'message-end');
    expect(end?.type === 'message-end' && end.toolUses[0]?.name).toBe('search_products');
    expect(end?.type === 'message-end' && end.toolUses[0]?.input).toEqual({
      query: 'phone 5G',
      priceMaxUsdCents: 30000,
      inStock: true,
      limit: 6,
    });
  });

  it('echoes tool results by product name after a tool_result turn', async () => {
    const llm = new FakeLlmClient();
    const events = await drain(
      llm.stream({
        system: '',
        messages: [
          { role: 'user', content: 'best phone' },
          {
            role: 'assistant',
            content: [{ type: 'tool_use', id: 'tu_1', name: 'search_products', input: {} }],
          },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'tu_1',
                content: JSON.stringify({
                  items: [{ name: 'Tecno Spark 30 5G', slug: 'tecno-spark-30-5g', price: '$249.00' }],
                }),
              },
            ],
          },
        ],
        tools: [],
        toolChoice: 'auto',
      }),
    );
    const text = events
      .filter((e): e is Extract<(typeof events)[number], { type: 'text-delta' }> => e.type === 'text-delta')
      .map((e) => e.text)
      .join('');
    expect(text).toContain('Tecno Spark 30 5G');
    expect(text).toContain('$249.00');
  });

  it('does not call tools when toolChoice is none', async () => {
    const llm = new FakeLlmClient();
    const events = await drain(
      llm.stream({
        system: '',
        messages: [{ role: 'user', content: 'best phone' }],
        tools: [{ name: 'search_products', description: '', input_schema: { type: 'object' } }],
        toolChoice: 'none',
      }),
    );
    const end = events.find((e) => e.type === 'message-end');
    expect(end?.type === 'message-end' && end.stopReason).toBe('end_turn');
  });

  it('follows a script when one is provided', async () => {
    const llm = new FakeLlmClient([{ text: 'The price is $199.' }]);
    const events = await drain(
      llm.stream({
        system: '',
        messages: [{ role: 'user', content: 'how much?' }],
        tools: [],
        toolChoice: 'auto',
      }),
    );
    expect(events.map((e) => (e.type === 'text-delta' ? e.text : '')).join('')).toBe('The price is $199.');
  });
});

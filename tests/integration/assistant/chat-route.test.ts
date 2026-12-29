import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/ai/chat/route';
import { createProduct } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

vi.mock('@/lib/auth', () => ({ auth: async () => null }));

function post(body: unknown, cookie = 'hh_cart=cart-token-1; hh_currency=USD; hh_country=SO'): Request {
  return new Request('http://localhost:3000/api/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify(body),
  });
}

async function readSse(res: Response): Promise<{ event: string; data: Record<string, unknown> }[]> {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((chunk) => {
      const [eventLine, dataLine] = chunk.split('\n');
      return {
        event: (eventLine ?? '').replace('event: ', ''),
        data: JSON.parse((dataLine ?? '').replace('data: ', '')) as Record<string, unknown>,
      };
    });
}

describe('POST /api/ai/chat', () => {
  beforeEach(async () => {
    await truncateAll();
    await createProduct({
      slug: 'tecno-spark-30-5g',
      name: 'Tecno Spark 30 5G',
      categoryPath: 'smartphones',
      variants: [{ priceUsdCents: 24900, stock: 12 }],
    });
  });

  it('streams text-delta, tool-result and done for a product question', async () => {
    const res = await POST(post({ message: 'best phone under $300 with 5G' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store, no-transform');
    expect(res.headers.get('x-accel-buffering')).toBe('no');

    const events = await readSse(res);
    expect(events.some((e) => e.event === 'text-delta')).toBe(true);
    const tool = events.find((e) => e.event === 'tool-result');
    expect(tool).toBeDefined();
    expect((tool?.data.products as { slug: string }[]).some((p) => p.slug === 'tecno-spark-30-5g')).toBe(
      true,
    );
    expect(events.at(-1)?.event).toBe('done');
    expect(typeof events.at(-1)?.data.conversationId).toBe('string');
  });

  it('persists the conversation and continues it on the next request', async () => {
    const first = await readSse(await POST(post({ message: 'hello' })));
    const conversationId = first.at(-1)?.data.conversationId as string;
    const second = await readSse(await POST(post({ message: 'and delivery to Mogadishu?', conversationId })));
    expect(second.at(-1)?.data.conversationId).toBe(conversationId);
  });

  it('returns 400 with a VALIDATION_ERROR body for an empty message', async () => {
    const res = await POST(post({ message: '' }));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  });

  it('returns 400 for a body that is not JSON', async () => {
    const res = await POST(
      new Request('http://localhost:3000/api/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'not json',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('restricts tools when a product context is supplied', async () => {
    const events = await readSse(
      await POST(post({ message: 'is this in stock?', context: { productSlug: 'tecno-spark-30-5g' } })),
    );
    const tool = events.find((e) => e.event === 'tool-result');
    expect(tool?.data.tool).toBe('get_product');
  });

  it('emits an error event (still HTTP 200) when the daily guest limit is exceeded', async () => {
    // ai:guest is 20/day, so the 21st request for one cart token must be limited.
    let events: { event: string }[] = [];
    for (let i = 0; i < 21; i += 1) {
      events = await readSse(
        await POST(post({ message: `q${i}` }, 'hh_cart=limit-token; hh_currency=USD; hh_country=SO')),
      );
    }
    expect(events.at(-1)?.event).toBe('error');
  });
});

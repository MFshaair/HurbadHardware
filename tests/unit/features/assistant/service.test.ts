import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeLlmClient } from '../../../fakes/fake-llm';
import type { ListingDTO, ProductCardDTO } from '@/features/catalog/dto';
import type { AssistantEvent } from '@/features/assistant/service';
import type { ToolDeps } from '@/features/assistant/tools';

const rateLimitMock = vi.fn(async () => ({ success: true, remaining: 19, reset: 0 }));
vi.mock('@/lib/ratelimit', () => ({ rateLimit: (...args: unknown[]) => rateLimitMock(...(args as [])) }));

const loadConversationMock = vi.fn(async () => ({
  id: null as string | null,
  messages: [] as { role: 'user' | 'assistant'; content: string }[],
}));
const saveConversationMock = vi.fn(
  async (_input: {
    id: string | null;
    sessionKey: string;
    userId: string | null;
    messages: unknown[];
  }): Promise<string> => 'conv_1',
);
vi.mock('@/features/assistant/repository', () => ({
  MAX_STORED_MESSAGES: 20,
  loadConversation: (...a: unknown[]) => loadConversationMock(...(a as [])),
  saveConversation: (...a: unknown[]) =>
    saveConversationMock(...(a as Parameters<typeof saveConversationMock>)),
}));

const card = (over: Partial<ProductCardDTO> = {}): ProductCardDTO => ({
  id: 'p1',
  slug: 'tecno-spark-30-5g',
  name: 'Tecno Spark 30 5G',
  brand: { name: 'Tecno', slug: 'tecno' },
  category: { slug: 'smartphones', path: 'smartphones', name: 'Smartphones' },
  image: null,
  price: { price: { amount: 24900, currency: 'USD' }, compareAt: null, usdCents: 24900, promotion: null },
  ratingAvg: 4.2,
  ratingCount: 7,
  availability: 'IN_STOCK',
  defaultVariantId: 'v1',
  isNew: true,
  hasOfficialWarranty: true,
  ...over,
});

function toolDeps(): ToolDeps {
  return {
    listProducts: vi.fn(async (): Promise<ListingDTO> => ({
      items: [card()],
      total: 1,
      page: 1,
      pageSize: 24,
      facets: [],
      sort: 'relevance',
      appliedFilters: [],
    })),
    getProductBySlug: vi.fn(async () => null),
    getCompareData: vi.fn(async () => ({ products: [], categoryName: '', rows: [] })),
    getCategoryTree: vi.fn(async () => []),
    listDeliveryZones: vi.fn(async () => []),
  };
}

const input = {
  message: 'best phone under $300 with 5G',
  conversationId: null,
  sessionKey: 'cart-token-1',
  userId: null,
  locale: 'en',
  currency: 'USD',
  country: 'SO',
} as const;

async function collect(gen: AsyncGenerator<AssistantEvent>): Promise<AssistantEvent[]> {
  const out: AssistantEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe('runAssistantTurn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitMock.mockResolvedValue({ success: true, remaining: 19, reset: 0 });
    loadConversationMock.mockResolvedValue({ id: null, messages: [] });
    saveConversationMock.mockResolvedValue('conv_1');
  });

  it('runs a tool round trip and emits text, tool-result and done', async () => {
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const llm = new FakeLlmClient();
    const deps = toolDeps();
    const events = await collect(runAssistantTurn({ ...input }, { llm, toolDeps: deps }));

    expect(deps.listProducts).toHaveBeenCalledTimes(1);
    const toolResult = events.find((e) => e.type === 'tool-result');
    expect(toolResult?.type === 'tool-result' && toolResult.tool).toBe('search_products');
    expect(toolResult?.type === 'tool-result' && toolResult.products.map((p) => p.slug)).toEqual([
      'tecno-spark-30-5g',
    ]);

    const text = events
      .filter((e): e is Extract<AssistantEvent, { type: 'text-delta' }> => e.type === 'text-delta')
      .map((e) => e.text)
      .join('');
    expect(text).toContain('Tecno Spark 30 5G');
    expect(text).toContain('$249.00');

    expect(events.at(-1)).toEqual({ type: 'done', conversationId: 'conv_1' });
    expect(llm.calls).toHaveLength(2);
  });

  it('uses ai:guest for guests and ai:user for signed-in customers', async () => {
    const { runAssistantTurn } = await import('@/features/assistant/service');
    await collect(
      runAssistantTurn({ ...input }, { llm: new FakeLlmClient([{ text: 'hi' }]), toolDeps: toolDeps() }),
    );
    expect(rateLimitMock).toHaveBeenCalledWith('ai:guest', 'cart-token-1');

    rateLimitMock.mockClear();
    await collect(
      runAssistantTurn(
        { ...input, userId: 'u1', sessionKey: 'u1' },
        { llm: new FakeLlmClient([{ text: 'hi' }]), toolDeps: toolDeps() },
      ),
    );
    expect(rateLimitMock).toHaveBeenCalledWith('ai:user', 'u1');
  });

  it('emits a RATE_LIMITED error event and calls no model when over the limit', async () => {
    rateLimitMock.mockResolvedValue({ success: false, remaining: 0, reset: 0 });
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const llm = new FakeLlmClient();
    const events = await collect(runAssistantTurn({ ...input }, { llm, toolDeps: toolDeps() }));
    expect(events).toEqual([
      { type: 'error', code: 'RATE_LIMITED', message: 'Daily assistant limit reached' },
    ]);
    expect(llm.calls).toHaveLength(0);
    expect(saveConversationMock).not.toHaveBeenCalled();
  });

  it('never states a price without a tool result', async () => {
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const events = await collect(
      runAssistantTurn(
        { ...input, message: 'how much is the Tecno Spark 30?' },
        { llm: new FakeLlmClient(), toolDeps: toolDeps() },
      ),
    );
    const text = events
      .filter((e): e is Extract<AssistantEvent, { type: 'text-delta' }> => e.type === 'text-delta')
      .map((e) => e.text)
      .join('');
    expect(text).toContain('I can only quote prices from our live catalog');
    expect(text).not.toMatch(/\$\d/);
    expect(events.some((e) => e.type === 'tool-result')).toBe(false);
  });

  it('stops after MAX_TOOL_ROUNDS tool rounds and finishes the answer with tools disabled', async () => {
    const { MAX_TOOL_ROUNDS, runAssistantTurn } = await import('@/features/assistant/service');
    const loop = Array.from({ length: 9 }, () => ({
      toolUse: { name: 'search_products', input: { query: 'x' } },
    }));
    const llm = new FakeLlmClient(loop);
    const deps = toolDeps();
    await collect(runAssistantTurn({ ...input }, { llm, toolDeps: deps }));
    expect(deps.listProducts).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS);
    expect(llm.calls).toHaveLength(MAX_TOOL_ROUNDS + 1);
    expect(llm.calls.at(-1)?.toolChoice).toBe('none');
  });

  it('restricts tools and adds product context in product mode', async () => {
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const llm = new FakeLlmClient([{ text: 'ok' }]);
    await collect(
      runAssistantTurn({ ...input, productSlug: 'tecno-spark-30-5g' }, { llm, toolDeps: toolDeps() }),
    );
    expect(llm.calls[0]?.tools.map((t) => t.name)).toEqual([
      'get_product',
      'compare_products',
      'get_delivery_info',
    ]);
    expect(llm.calls[0]?.system).toContain('PRODUCT CONTEXT: slug=tecno-spark-30-5g');
  });

  it('replays prior turns and persists the new pair with the shown product slugs', async () => {
    loadConversationMock.mockResolvedValue({
      id: 'conv_1',
      messages: [
        { role: 'user', content: 'earlier' },
        { role: 'assistant', content: 'answer' },
      ],
    });
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const llm = new FakeLlmClient();
    await collect(runAssistantTurn({ ...input, conversationId: 'conv_1' }, { llm, toolDeps: toolDeps() }));

    expect(llm.calls[0]?.messages.slice(0, 2)).toEqual([
      { role: 'user', content: 'earlier' },
      { role: 'assistant', content: 'answer' },
    ]);
    const saved = saveConversationMock.mock.calls[0]?.[0] as {
      messages: { role: string; content: string; productSlugs?: string[] }[];
    };
    expect(saved.messages.at(-2)).toMatchObject({ role: 'user', content: 'best phone under $300 with 5G' });
    expect(saved.messages.at(-1)?.role).toBe('assistant');
    expect(saved.messages.at(-1)?.productSlugs).toEqual(['tecno-spark-30-5g']);
  });

  it('emits an INTERNAL error event when the model throws', async () => {
    const { runAssistantTurn } = await import('@/features/assistant/service');
    const broken = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new Error('boom');
      },
    };
    const events = await collect(runAssistantTurn({ ...input }, { llm: broken, toolDeps: toolDeps() }));
    expect(events.at(-1)).toEqual({
      type: 'error',
      code: 'INTERNAL',
      message: 'The assistant is unavailable right now',
    });
  });
});

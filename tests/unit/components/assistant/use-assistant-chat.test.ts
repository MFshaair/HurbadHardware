import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAssistantChat } from '@/components/assistant/use-assistant-chat';

function sseResponse(frames: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const f of frames) controller.enqueue(enc.encode(f));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useAssistantChat', () => {
  it('appends the user bubble, streams the answer and stores the conversation id', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          frame('text-delta', { text: 'Hel' }),
          frame('text-delta', { text: 'lo' }),
          frame('done', { conversationId: 'conv_1' }),
        ]),
      ),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('hi');
    });
    await waitFor(() => {
      expect(result.current.status).toBe('idle');
    });
    expect(result.current.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'hi'],
      ['assistant', 'Hello'],
    ]);
    expect(result.current.conversationId).toBe('conv_1');
  });

  it('splits frames that arrive across chunk boundaries', async () => {
    const whole = frame('text-delta', { text: 'abc' }) + frame('done', { conversationId: 'c' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => sseResponse([whole.slice(0, 12), whole.slice(12)])),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('hi');
    });
    await waitFor(() => {
      expect(result.current.messages[1]?.text).toBe('abc');
    });
  });

  it('attaches product cards from a tool-result event to the assistant bubble', async () => {
    const products = [{ slug: 'tecno-spark-30-5g', name: 'Tecno Spark 30 5G' }];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          frame('tool-result', { tool: 'search_products', products }),
          frame('text-delta', { text: 'Found one.' }),
          frame('done', { conversationId: 'c' }),
        ]),
      ),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('phones');
    });
    await waitFor(() => {
      expect(result.current.messages[1]?.products).toHaveLength(1);
    });
    expect(result.current.messages[1]?.products[0]?.slug).toBe('tecno-spark-30-5g');
  });

  it('records the error code from an error event', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => sseResponse([frame('error', { code: 'RATE_LIMITED', message: 'no' })])),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('hi');
    });
    await waitFor(() => {
      expect(result.current.messages[1]?.errorCode).toBe('RATE_LIMITED');
    });
    expect(result.current.status).toBe('idle');
  });

  it('records INTERNAL when the request itself fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('hi');
    });
    await waitFor(() => {
      expect(result.current.messages[1]?.errorCode).toBe('INTERNAL');
    });
  });

  it('posts the product slug context and the conversation id', async () => {
    const fetchMock = vi.fn(async (..._args: Parameters<typeof fetch>) =>
      sseResponse([frame('done', { conversationId: 'c1' })]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useAssistantChat({ productSlug: 'tecno-spark-30-5g' }));
    await act(async () => {
      await result.current.send('first');
    });
    await act(async () => {
      await result.current.send('second');
    });
    const [, init] = fetchMock.mock.calls[1]!;
    const body = JSON.parse(init!.body as string) as Record<string, unknown>;
    expect(body).toEqual({
      message: 'second',
      conversationId: 'c1',
      context: { productSlug: 'tecno-spark-30-5g' },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/ai/chat');
  });

  it('ignores an empty message and refuses a second send while streaming', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate;
        return sseResponse([frame('done', { conversationId: 'c' })]);
      }),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('   ');
    });
    expect(result.current.messages).toHaveLength(0);

    let pending: Promise<void>;
    act(() => {
      pending = result.current.send('one');
    });
    await waitFor(() => {
      expect(result.current.status).toBe('streaming');
    });
    await act(async () => {
      await result.current.send('two');
    });
    expect(result.current.messages.filter((m) => m.role === 'user')).toHaveLength(1);
    await act(async () => {
      release();
      await pending;
    });
  });

  it('reset clears the transcript and the conversation id', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => sseResponse([frame('done', { conversationId: 'c1' })])),
    );
    const { result } = renderHook(() => useAssistantChat());
    await act(async () => {
      await result.current.send('hi');
    });
    act(() => {
      result.current.reset();
    });
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversationId).toBeNull();
  });
});

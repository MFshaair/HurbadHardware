import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';

// Minimal stand-in for the SDK MessageStream: async-iterable of events + finalMessage()
function makeStream(events: unknown[], final: Partial<Anthropic.Message>) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const e of events) yield e;
    },
    finalMessage: async () => final as Anthropic.Message,
  };
}

const streamMock = vi.fn();
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { stream: streamMock };
    constructor(public opts: unknown) {}
  },
}));

describe('AnthropicLlmClient', () => {
  beforeEach(() => {
    streamMock.mockClear();
  });

  it('yields text deltas then a message-end with tool uses', async () => {
    const toolUse: Anthropic.ToolUseBlock = {
      type: 'tool_use',
      id: 'tu_1',
      name: 'search_products',
      input: { query: 'phone' },
      caller: { type: 'direct' },
    };
    streamMock.mockReturnValueOnce(
      makeStream(
        [
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Let me ' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'check.' } },
        ],
        {
          stop_reason: 'tool_use',
          content: [{ type: 'text', text: 'Let me check.', citations: null }, toolUse],
          usage: { input_tokens: 10, output_tokens: 5 } as Anthropic.Usage,
        },
      ),
    );
    const { AnthropicLlmClient } = await import('@/features/assistant/providers/anthropic');
    const client = new AnthropicLlmClient('key');
    const events = [];
    for await (const ev of client.stream({
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      toolChoice: 'auto',
    }))
      events.push(ev);

    expect(events[0]).toEqual({ type: 'text-delta', text: 'Let me ' });
    expect(events[1]).toEqual({ type: 'text-delta', text: 'check.' });
    const end = events[2];
    expect(end?.type).toBe('message-end');
    if (end?.type === 'message-end') {
      expect(end.stopReason).toBe('tool_use');
      expect(end.toolUses).toEqual([toolUse]);
      expect(end.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    }
  });

  it('passes model, system, tools and tool_choice to the SDK', async () => {
    streamMock.mockReturnValueOnce(
      makeStream([], {
        stop_reason: 'end_turn',
        content: [],
        usage: { input_tokens: 1, output_tokens: 1 } as Anthropic.Usage,
      }),
    );
    const { AnthropicLlmClient } = await import('@/features/assistant/providers/anthropic');
    const client = new AnthropicLlmClient('key');
    const tools: Anthropic.Tool[] = [
      { name: 't', description: 'd', input_schema: { type: 'object', properties: {} } },
    ];
    for await (const _ of client.stream({
      system: 'S',
      messages: [{ role: 'user', content: 'x' }],
      tools,
      toolChoice: 'none',
    })) {
      /* drain */
    }
    const params = streamMock.mock.calls[0]?.[0] as Anthropic.MessageStreamParams;
    expect(params.model).toBe('claude-sonnet-5');
    expect(params.system).toBe('S');
    expect(params.tools).toEqual(tools);
    expect(params.tool_choice).toEqual({ type: 'none' });
    expect(params.max_tokens).toBe(4096);
  });
});

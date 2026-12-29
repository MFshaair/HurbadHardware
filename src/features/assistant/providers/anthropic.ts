import Anthropic from '@anthropic-ai/sdk';
import {
  ASSISTANT_MODEL,
  DEFAULT_MAX_TOKENS,
  type ChatEvent,
  type ChatInput,
  type LlmClient,
} from '../ports';

export class AnthropicLlmClient implements LlmClient {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    // 60 s per request; the route's maxDuration is 60 s as well. Retries: SDK default (2) on 429/5xx.
    this.client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });
  }

  async *stream(input: ChatInput): AsyncIterable<ChatEvent> {
    const stream = this.client.messages.stream(
      {
        model: ASSISTANT_MODEL,
        max_tokens: input.maxTokens ?? DEFAULT_MAX_TOKENS,
        system: input.system,
        tools: input.tools,
        tool_choice: { type: input.toolChoice },
        messages: input.messages,
      },
      { signal: input.signal },
    );

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { type: 'text-delta', text: event.delta.text };
      }
    }

    const final = await stream.finalMessage();
    const toolUses = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    yield {
      type: 'message-end',
      stopReason: final.stop_reason,
      content: final.content,
      toolUses,
      usage: { inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens },
    };
  }
}

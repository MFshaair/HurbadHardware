import type Anthropic from '@anthropic-ai/sdk';
import type { ChatEvent, ChatInput, LlmClient } from '@/features/assistant/ports';

/** One scripted turn. `text` is streamed in 3-char chunks; `toolUse` (if set) ends the turn with stop_reason tool_use. */
export interface FakeScriptTurn {
  text?: string;
  toolUse?: { name: string; input: Record<string, unknown> };
}

interface ToolResultShape {
  items?: { name: string; slug: string; price: string }[];
  product?: { name: string; slug: string; price: string; availability: string };
  zones?: { city: string; fee: string; eta: string }[];
  error?: string;
}

let counter = 0;

/**
 * 12-testing.md §3: "scripted responses; echoes tool results".
 * Without a script it behaves like a well-prompted model: it calls a catalog tool for product/delivery
 * questions and, once tool results are present, answers by listing them. It never states a price that
 * did not come from a tool result.
 */
export class FakeLlmClient implements LlmClient {
  public readonly calls: ChatInput[] = [];
  private cursor = 0;

  constructor(private readonly script: FakeScriptTurn[] = []) {}

  async *stream(input: ChatInput): AsyncIterable<ChatEvent> {
    this.calls.push(input);
    const turn = this.script[this.cursor] ?? this.decide(input);
    if (this.script.length > 0) this.cursor = Math.min(this.cursor + 1, this.script.length - 1);

    const content: Anthropic.ContentBlock[] = [];
    if (turn.text) {
      for (let i = 0; i < turn.text.length; i += 3) {
        yield { type: 'text-delta', text: turn.text.slice(i, i + 3) };
      }
      content.push({ type: 'text', text: turn.text, citations: null });
    }
    const toolUses: Anthropic.ToolUseBlock[] = [];
    if (turn.toolUse && input.toolChoice !== 'none') {
      const block: Anthropic.ToolUseBlock = {
        type: 'tool_use',
        id: `tu_fake_${++counter}`,
        name: turn.toolUse.name,
        input: turn.toolUse.input,
        caller: { type: 'direct' },
      };
      content.push(block);
      toolUses.push(block);
    }
    yield {
      type: 'message-end',
      stopReason: toolUses.length > 0 ? 'tool_use' : 'end_turn',
      content,
      toolUses,
      usage: { inputTokens: 50, outputTokens: 20 },
    };
  }

  private decide(input: ChatInput): FakeScriptTurn {
    const last = input.messages[input.messages.length - 1];
    if (!last) return { text: 'Hello! How can I help you shop today?' };

    // After tool results: echo them.
    if (Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_result')) {
      const parts: string[] = [];
      for (const block of last.content) {
        if (block.type !== 'tool_result' || typeof block.content !== 'string') continue;
        let parsed: ToolResultShape;
        try {
          parsed = JSON.parse(block.content) as ToolResultShape;
        } catch {
          continue;
        }
        if (parsed.items?.length) {
          parts.push(
            'Here is what I found:\n' + parsed.items.map((p) => `- **${p.name}** — ${p.price}`).join('\n'),
          );
        } else if (parsed.items) {
          parts.push('I could not find matching products in our catalog.');
        }
        if (parsed.product)
          parts.push(
            `**${parsed.product.name}** is ${parsed.product.price} (${parsed.product.availability}).`,
          );
        if (parsed.zones) parts.push(parsed.zones.map((z) => `- ${z.city}: ${z.fee}, ${z.eta}`).join('\n'));
        if (parsed.error) parts.push(`Sorry — ${parsed.error}`);
      }
      return { text: parts.join('\n\n') || 'Done.' };
    }

    const text =
      typeof last.content === 'string'
        ? last.content
        : last.content.map((b) => (b.type === 'text' ? b.text : '')).join(' ');
    const has = (name: string) => input.tools.some((t) => t.name === name);
    const productSlug = /PRODUCT CONTEXT: slug=([a-z0-9-]+)/.exec(input.system)?.[1];

    if (productSlug && has('get_product')) {
      return {
        text: 'Let me check this product.',
        toolUse: { name: 'get_product', input: { slug: productSlug } },
      };
    }
    if (/deliver|shipping|gaarsiin/i.test(text) && has('get_delivery_info')) {
      const city = /to ([A-Z][a-z]+)/.exec(text)?.[1];
      return { toolUse: { name: 'get_delivery_info', input: city ? { city } : {} } };
    }
    if (/phone|laptop|tablet|router|camera|printer|taleefan|under \$/i.test(text) && has('search_products')) {
      const max = /under \$(\d+)/i.exec(text)?.[1];
      const toolInput: Record<string, unknown> = {
        query: /phone/i.test(text) ? 'phone' : text.slice(0, 40),
        inStock: true,
        limit: 6,
      };
      if (/5g/i.test(text)) toolInput.query = `${toolInput.query as string} 5G`;
      if (max) toolInput.priceMaxUsdCents = Number(max) * 100;
      return { text: '', toolUse: { name: 'search_products', input: toolInput } };
    }
    if (/price|how much|qiimo/i.test(text)) {
      return {
        text: 'I can only quote prices from our live catalog. Which product would you like me to look up?',
      };
    }
    return {
      text: 'I can help you find phones, laptops, networking gear and more. What are you looking for?',
    };
  }
}

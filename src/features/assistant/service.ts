import type Anthropic from '@anthropic-ai/sdk';
import type { CountryCode, CurrencyCode, Locale } from '@prisma/client';
import type { ProductCardDTO } from '@/features/catalog/dto';
import type { ErrorCode } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getLlmClient } from '@/lib/providers';
import { rateLimit } from '@/lib/ratelimit';
import type { LlmClient } from './ports';
import { buildSystemPrompt } from './prompt';
import { loadConversation, saveConversation, type StoredMessage } from './repository';
import { executeTool, toolsForMode, type ToolDeps } from './tools';

/** ADR-011 tool loop bound: at most 4 rounds of tool calls per answer. */
export const MAX_TOOL_ROUNDS = 4;

export interface AssistantTurnInput {
  message: string;
  conversationId: string | null;
  /** hh_cart token for guests, user id for signed-in customers (04-api-contracts.md §12). */
  sessionKey: string;
  userId: string | null;
  locale: Locale;
  currency: CurrencyCode;
  country: CountryCode;
  productSlug?: string;
  signal?: AbortSignal;
}

export type AssistantEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'tool-result'; tool: string; products: ProductCardDTO[] }
  | { type: 'done'; conversationId: string }
  | { type: 'error'; code: ErrorCode; message: string };

export interface AssistantDeps {
  llm?: LlmClient;
  toolDeps?: ToolDeps;
}

function toModelMessages(stored: StoredMessage[]): Anthropic.MessageParam[] {
  return stored.map((m) => ({ role: m.role, content: m.content }));
}

export async function* runAssistantTurn(
  input: AssistantTurnInput,
  deps: AssistantDeps = {},
): AsyncGenerator<AssistantEvent> {
  const limiter = input.userId ? 'ai:user' : 'ai:guest';
  const identifier = input.userId ?? input.sessionKey;
  const limit = await rateLimit(limiter, identifier);
  if (!limit.success) {
    yield { type: 'error', code: 'RATE_LIMITED', message: 'Daily assistant limit reached' };
    return;
  }

  const llm = deps.llm ?? getLlmClient();
  const mode = input.productSlug ? 'product' : 'general';
  const tools = toolsForMode(mode);
  const system = buildSystemPrompt({
    locale: input.locale,
    currency: input.currency,
    country: input.country,
    productSlug: input.productSlug,
  });

  const prior = await loadConversation(input.conversationId, input.sessionKey);
  const messages: Anthropic.MessageParam[] = [
    ...toModelMessages(prior.messages),
    { role: 'user', content: input.message },
  ];

  let answer = '';
  const shownSlugs: string[] = [];

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
      const lastRound = round === MAX_TOOL_ROUNDS;
      let toolUses: Anthropic.ToolUseBlock[] = [];
      // The whole content array is replayed verbatim on the next request so any non-text blocks
      // the model returns (e.g. thinking) are echoed back unchanged.
      let assistantContent: Anthropic.ContentBlock[] = [];

      for await (const event of llm.stream({
        system,
        messages,
        tools,
        toolChoice: lastRound ? 'none' : 'auto',
        signal: input.signal,
      })) {
        if (event.type === 'text-delta') {
          answer += event.text;
          yield { type: 'text-delta', text: event.text };
        } else {
          toolUses = event.toolUses;
          assistantContent = event.content;
        }
      }

      if (toolUses.length === 0) break;

      messages.push({ role: 'assistant', content: assistantContent });

      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const use of toolUses) {
        // Tool calls must run in order: the model expects one tool_result per tool_use, in the order it asked.
        const payload = await executeTool(
          use.name,
          use.input,
          { locale: input.locale, currency: input.currency, country: input.country },
          deps.toolDeps,
        );
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: payload.text,
          ...(payload.isError ? { is_error: true } : {}),
        });
        if (payload.products && payload.products.length > 0) {
          for (const p of payload.products) if (!shownSlugs.includes(p.slug)) shownSlugs.push(p.slug);
          yield { type: 'tool-result', tool: use.name, products: payload.products };
        }
      }
      // All results for one assistant turn go back in a single user message.
      messages.push({ role: 'user', content: results });
    }
  } catch (err) {
    logger.error('assistant turn failed', { err, sessionKey: input.sessionKey });
    yield { type: 'error', code: 'INTERNAL', message: 'The assistant is unavailable right now' };
    return;
  }

  const conversationId = await saveConversation({
    id: prior.id,
    sessionKey: input.sessionKey,
    userId: input.userId,
    messages: [
      ...prior.messages,
      { role: 'user', content: input.message },
      { role: 'assistant', content: answer, ...(shownSlugs.length > 0 ? { productSlugs: shownSlugs } : {}) },
    ],
  });

  yield { type: 'done', conversationId };
}

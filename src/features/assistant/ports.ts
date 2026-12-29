import type Anthropic from '@anthropic-ai/sdk';
import type { ProductCardDTO } from '@/features/catalog/dto';

/** ADR-011: assistant model. Exact id; never append a date suffix. */
export const ASSISTANT_MODEL = 'claude-sonnet-5' as const;

export const DEFAULT_MAX_TOKENS = 4096;

export interface ChatInput {
  system: string;
  messages: Anthropic.MessageParam[];
  tools: Anthropic.Tool[];
  toolChoice: 'auto' | 'none';
  maxTokens?: number;
  signal?: AbortSignal;
}

export type ChatEvent =
  | { type: 'text-delta'; text: string }
  | {
      type: 'message-end';
      stopReason: Anthropic.Message['stop_reason'];
      content: Anthropic.ContentBlock[];
      toolUses: Anthropic.ToolUseBlock[];
      usage: { inputTokens: number; outputTokens: number };
    };

/** 02-architecture.md §5 port. One call = one model turn; the service owns the tool loop. */
export interface LlmClient {
  stream(input: ChatInput): AsyncIterable<ChatEvent>;
}

/** What a tool executor returns: compact text for the model, optional cards for the UI. */
export interface ToolResultPayload {
  text: string;
  isError?: boolean;
  products?: ProductCardDTO[];
}

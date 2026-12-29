'use client';

import { useCallback, useRef, useState } from 'react';
import type { ProductCardDTO } from '@/features/catalog/dto';

export interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  products: ProductCardDTO[];
  errorCode?: string;
}

export interface UseAssistantChat {
  messages: ChatBubble[];
  status: 'idle' | 'streaming';
  conversationId: string | null;
  send: (text: string) => Promise<void>;
  stop: () => void;
  reset: () => void;
}

let bubbleSeq = 0;
const nextId = () => `b${++bubbleSeq}`;

/** Parses a buffer of SSE frames; returns the complete frames plus the unterminated remainder. */
function takeFrames(buffer: string): { frames: { event: string; data: unknown }[]; rest: string } {
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  const frames: { event: string; data: unknown }[] = [];
  for (const part of parts) {
    let event = 'message';
    let data = '';
    for (const line of part.split('\n')) {
      if (line.startsWith('event: ')) event = line.slice(7);
      else if (line.startsWith('data: ')) data += line.slice(6);
    }
    if (!data) continue;
    try {
      frames.push({ event, data: JSON.parse(data) as unknown });
    } catch {
      // Ignore a malformed frame rather than breaking the stream.
    }
  }
  return { frames, rest };
}

export function useAssistantChat(opts: { productSlug?: string } = {}): UseAssistantChat {
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [status, setStatus] = useState<'idle' | 'streaming'>('idle');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamingRef = useRef(false);

  const patchLast = useCallback((patch: (b: ChatBubble) => ChatBubble) => {
    setMessages((prev) => {
      const last = prev.at(-1);
      if (!last) return prev;
      return [...prev.slice(0, -1), patch(last)];
    });
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || streamingRef.current) return;
      streamingRef.current = true;
      setStatus('streaming');

      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: 'user', text: message, products: [] },
        { id: nextId(), role: 'assistant', text: '', products: [] },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message,
            ...(conversationId ? { conversationId } : {}),
            ...(opts.productSlug ? { context: { productSlug: opts.productSlug } } : {}),
          }),
        });

        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { frames, rest } = takeFrames(buffer);
          buffer = rest;
          for (const f of frames) {
            const data = f.data as Record<string, unknown>;
            if (f.event === 'text-delta') {
              const delta = typeof data.text === 'string' ? data.text : '';
              patchLast((b) => ({ ...b, text: b.text + delta }));
            } else if (f.event === 'tool-result') {
              const products = (data.products ?? []) as ProductCardDTO[];
              patchLast((b) => ({
                ...b,
                products: [
                  ...b.products,
                  ...products.filter((p) => !b.products.some((x) => x.slug === p.slug)),
                ],
              }));
            } else if (f.event === 'done') {
              setConversationId(typeof data.conversationId === 'string' ? data.conversationId : '');
            } else if (f.event === 'error') {
              const code = typeof data.code === 'string' ? data.code : 'INTERNAL';
              patchLast((b) => ({ ...b, errorCode: code }));
            }
          }
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          patchLast((b) => ({ ...b, errorCode: 'INTERNAL' }));
        }
      } finally {
        abortRef.current = null;
        streamingRef.current = false;
        setStatus('idle');
      }
    },
    [conversationId, opts.productSlug, patchLast],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setConversationId(null);
    setStatus('idle');
  }, []);

  return { messages, status, conversationId, send, stop, reset };
}

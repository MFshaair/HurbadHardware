'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { AssistantMessage } from './assistant-message';
import { SuggestedPrompts } from './suggested-prompts';
import { useAssistantChat } from './use-assistant-chat';

export interface AssistantChatProps {
  productSlug?: string;
  autoFocus?: boolean;
  className?: string;
}

export function AssistantChat({ productSlug, autoFocus = false, className }: AssistantChatProps) {
  const t = useTranslations('assistant');
  const { messages, status, send, stop, reset } = useAssistantChat({ productSlug });
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = logRef.current;
    if (node && typeof node.scrollTo === 'function') {
      node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    }
  }, [messages]);

  const streaming = status === 'streaming';

  async function submit(text: string) {
    if (!text.trim() || streaming) return;
    setDraft('');
    await send(text);
  }

  const lastBubble = messages.at(-1);
  const showThinking = streaming && lastBubble?.role === 'assistant' && lastBubble.text.length === 0;

  return (
    <section className={cn('flex h-full flex-col gap-4', className)} aria-label={t('title')}>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl">{t('title')}</h1>
          <p className="text-sm text-ink-2">{t('tagline')}</p>
        </div>
        {messages.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            {t('newChat')}
          </Button>
        )}
      </header>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={t('title')}
        className="flex-1 space-y-4 overflow-y-auto pr-1"
      >
        {messages.length === 0 ? (
          <SuggestedPrompts productMode={Boolean(productSlug)} onPick={(p) => void submit(p)} />
        ) : (
          messages.map((message) => <AssistantMessage key={message.id} message={message} />)
        )}
        {showThinking && <p className="text-sm text-ink-2">{t('thinking')}</p>}
      </div>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(draft);
        }}
      >
        <Textarea
          aria-label={t('inputLabel')}
          placeholder={t('placeholder')}
          value={draft}
          rows={2}
          autoFocus={autoFocus}
          maxLength={1000}
          onChange={(e) => {
            setDraft(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit(draft);
            }
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-ink-3">{t('disclaimer')}</p>
          {streaming ? (
            <Button type="button" variant="outline" onClick={stop}>
              {t('stop')}
            </Button>
          ) : (
            <Button type="submit" disabled={draft.trim().length === 0}>
              {t('send')}
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

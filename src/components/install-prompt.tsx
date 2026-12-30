'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

/** Chrome's non-standard install event. Not in lib.dom, so it is typed here. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const VIEWS_KEY = 'hh_pwa_views';
const DISMISSED_KEY = 'hh_pwa_dismissed';
/** 10-design-system.md §8: show after 2 page views. */
const MIN_VIEWS = 2;

function readNumber(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? '0');
  } catch {
    return 0;
  }
}

export function InstallPrompt() {
  const t = useTranslations('pwa');
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    let views = 0;
    try {
      if (localStorage.getItem(DISMISSED_KEY) === '1') return;
      views = readNumber(VIEWS_KEY) + 1;
      localStorage.setItem(VIEWS_KEY, String(views));
    } catch {
      return;
    }
    setEligible(views >= MIN_VIEWS);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, []);

  if (!deferred || !eligible) return null;

  async function install() {
    const event = deferred;
    setDeferred(null);
    await event?.prompt();
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Storage blocked: hiding for this session is enough.
    }
    setDeferred(null);
  }

  return (
    <div
      role="dialog"
      aria-label={t('installTitle')}
      className="fixed inset-x-3 bottom-3 z-40 rounded-lg border border-hairline bg-card p-4 shadow-2 sm:left-auto sm:w-96 dark:border-hairline-dark"
    >
      <p className="font-display text-base">{t('installTitle')}</p>
      <p className="mt-1 text-sm text-ink-2">{t('installBody')}</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
          {t('dismiss')}
        </Button>
        <Button type="button" size="sm" onClick={() => void install()}>
          {t('install')}
        </Button>
      </div>
    </div>
  );
}

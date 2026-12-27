'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2Icon } from 'lucide-react';

export function PaymentPushWaiting({
  methodName,
  maskedPhone,
  expiresAt,
}: {
  methodName: string;
  maskedPhone: string;
  expiresAt: string | null;
}) {
  const t = useTranslations('payment.push');
  const [secondsLeft, setSecondsLeft] = useState(() => remaining(expiresAt));

  useEffect(() => {
    if (expiresAt === null) return;
    const id = setInterval(() => {
      setSecondsLeft(remaining(expiresAt));
    }, 1_000);
    return () => {
      clearInterval(id);
    };
  }, [expiresAt]);

  return (
    <div className="space-y-3 text-center">
      <h1 className="text-xl font-semibold">{t('title')}</h1>
      <p>{t('body', { phone: maskedPhone })}</p>
      <p className="text-sm text-muted-foreground">{methodName}</p>
      <p role="status" aria-live="polite" className="flex items-center justify-center gap-2 text-sm">
        <Loader2Icon aria-hidden className="size-4 animate-spin" /> {t('waiting')}
      </p>
      {expiresAt !== null && (
        <p className="text-sm text-muted-foreground tabular-nums">
          {t('secondsLeft', { seconds: secondsLeft })}
        </p>
      )}
    </div>
  );
}

function remaining(expiresAt: string | null): number {
  if (expiresAt === null) return 0;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

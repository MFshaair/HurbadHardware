'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import type { PaymentMethod, PaymentStatus } from '@prisma/client';
import type { PaymentMethodDTO } from '@/features/payments';
import { pollPaymentStatus, retryPayment } from '@/features/payments/actions';
import { useRouter } from '@/lib/i18n/navigation';
import { Button } from '@/components/ui/button';
import { PaymentMethodPicker } from './PaymentMethodPicker';
import { PaymentPushWaiting } from './PaymentPushWaiting';

const POLL_MS = 3_000;
const TERMINAL_FAILURES: PaymentStatus[] = ['FAILED', 'EXPIRED', 'CANCELLED'];

export interface PayClientPayment {
  id: string;
  kind: 'push' | 'redirect' | 'immediate';
  status: PaymentStatus;
  checkoutUrl: string | null;
  method: PaymentMethod;
  maskedPayerPhone: string | null;
  expiresAt: string | null;
}

export function PayClient({
  orderId,
  orderNumber,
  payment,
  methods,
  autoRedirect,
}: {
  orderId: string;
  orderNumber: string;
  payment: PayClientPayment;
  methods: PaymentMethodDTO[];
  autoRedirect: boolean;
}) {
  const t = useTranslations('payment');
  const router = useRouter();
  const [current, setCurrent] = useState(payment);
  const [status, setStatus] = useState<PaymentStatus>(payment.status);
  const [showPicker, setShowPicker] = useState(false);
  const [nextMethod, setNextMethod] = useState<PaymentMethod>(payment.method);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const stopped = useRef(false);

  // 05 §7: a redirect payment leaves immediately unless we came back with ?ret=1.
  useEffect(() => {
    if (autoRedirect && current.kind === 'redirect' && current.checkoutUrl !== null) {
      window.location.assign(current.checkoutUrl);
    }
  }, [autoRedirect, current]);

  const tick = useCallback(async () => {
    if (stopped.current) return;
    const res = await pollPaymentStatus({ paymentId: current.id });
    if (!res.ok) return;
    setStatus(res.data.status);
    if (res.data.status === 'SUCCEEDED') {
      stopped.current = true;
      router.replace(`/order/${res.data.orderNumber}/confirmation`);
    } else if (TERMINAL_FAILURES.includes(res.data.status)) {
      stopped.current = true;
    }
  }, [current.id, router]);

  // router (from useRouter()) is not guaranteed to be referentially stable across renders, so
  // tick's identity can change on every re-render even though nothing about the polled payment
  // did. Keying the interval on tick's identity would then tear it down and recreate it on every
  // such render, resetting stopped.current — restarting polling right after a terminal failure.
  // Call the latest tick through a ref instead, and only restart the interval when the actual
  // payment id changes.
  const tickRef = useRef(tick);
  tickRef.current = tick;

  useEffect(() => {
    stopped.current = false;
    const id = setInterval(() => {
      void tickRef.current();
    }, POLL_MS);
    return () => {
      clearInterval(id);
    };
  }, [current.id]);

  const onRetry = () => {
    setError(null);
    startTransition(async () => {
      const res = await retryPayment({ orderId, paymentMethod: nextMethod, payerPhone: undefined });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const started = res.data;
      stopped.current = false;
      setShowPicker(false);
      setStatus(started.status ?? 'PENDING');
      setCurrent({
        id: started.paymentId,
        kind: started.kind,
        status: started.status ?? 'PENDING',
        checkoutUrl: started.checkoutUrl ?? null,
        method: nextMethod,
        maskedPayerPhone: current.maskedPayerPhone,
        expiresAt: started.expiresAt ?? null,
      });
      if (started.kind === 'redirect' && started.checkoutUrl) window.location.assign(started.checkoutUrl);
      if (started.kind === 'immediate' && started.status === 'SUCCEEDED')
        router.replace(`/order/${orderNumber}/confirmation`);
    });
  };

  const methodName = methods.find((m) => m.method === current.method)?.displayName ?? current.method;
  const failed = TERMINAL_FAILURES.includes(status);

  return (
    <div className="mx-auto max-w-md space-y-6 py-10">
      <p className="text-center text-sm text-muted-foreground">{t('pay.orderNumber', { orderNumber })}</p>
      {error !== null && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm">
          {error}
        </p>
      )}

      {!failed && current.kind === 'push' && (
        <PaymentPushWaiting
          methodName={methodName}
          maskedPhone={current.maskedPayerPhone ?? ''}
          expiresAt={current.expiresAt}
        />
      )}

      {!failed && current.kind === 'redirect' && (
        <div className="space-y-3 text-center">
          <h1 className="text-xl font-semibold">{t('redirect.title')}</h1>
          <p>{t('redirect.body')}</p>
          {current.checkoutUrl !== null && (
            <a
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-primary-foreground"
              href={current.checkoutUrl}
            >
              {t('redirect.cta')}
            </a>
          )}
        </div>
      )}

      {status === 'SUCCEEDED' && (
        <div className="space-y-2 text-center">
          <h1 className="text-xl font-semibold">{t('success.title')}</h1>
          <p>{t('success.body')}</p>
        </div>
      )}

      {failed && (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-semibold">{t('failed.title')}</h1>
          <p>{t('failed.body')}</p>
          {showPicker && (
            <div className="text-left">
              <p className="mb-2 text-sm font-medium">{t('chooseMethod')}</p>
              <PaymentMethodPicker methods={methods} value={nextMethod} onChange={setNextMethod} />
            </div>
          )}
          <div className="flex justify-center gap-3">
            <Button type="button" onClick={onRetry} disabled={pending}>
              {t('retry')}
            </Button>
            {!showPicker && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowPicker(true);
                }}
              >
                {t('changeMethod')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

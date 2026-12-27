'use client';

import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const STEP_KEYS = ['contact', 'delivery', 'payment', 'review'] as const;

export interface CheckoutStepperProps {
  current: 1 | 2 | 3 | 4;
  /** Highest step the customer has finished; steps above it are locked. */
  completed: number;
  onEdit: (step: 1 | 2 | 3 | 4) => void;
  children: React.ReactNode[];
}

export function CheckoutStepper({ current, completed, onEdit, children }: CheckoutStepperProps) {
  const t = useTranslations('checkout');
  return (
    <ol className="space-y-3" aria-label={t('title')}>
      {STEP_KEYS.map((key, index) => {
        const step = (index + 1) as 1 | 2 | 3 | 4;
        const isCurrent = step === current;
        const isDone = step <= completed && !isCurrent;
        const locked = step > completed + 1;
        return (
          <li key={key} className="rounded-lg border">
            <h2>
              <button
                type="button"
                onClick={() => {
                  if (!locked && !isCurrent) onEdit(step);
                }}
                disabled={locked}
                aria-current={isCurrent ? 'step' : undefined}
                aria-expanded={isCurrent}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-3 text-left',
                  locked && 'cursor-not-allowed opacity-50',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs',
                    isDone && 'bg-primary text-primary-foreground',
                  )}
                >
                  {isDone ? <Check aria-hidden className="size-3.5" /> : step}
                </span>
                <span className="font-medium">{t(`steps.${key}`)}</span>
                {isDone && <span className="ml-auto text-sm underline">{t('edit')}</span>}
              </button>
            </h2>
            {isCurrent && <div className="border-t px-4 py-4">{children[index]}</div>}
          </li>
        );
      })}
    </ol>
  );
}

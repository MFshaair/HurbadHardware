'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

const GENERAL_KEYS = ['budgetPhone', 'editingLaptop', 'delivery', 'warranty'] as const;
const PRODUCT_KEYS = ['inStock', 'specs', 'warranty', 'delivery'] as const;

export function SuggestedPrompts({
  productMode,
  onPick,
}: {
  productMode: boolean;
  onPick: (prompt: string) => void;
}) {
  const t = useTranslations('assistant');
  const keys = productMode ? PRODUCT_KEYS : GENERAL_KEYS;
  const ns = productMode ? 'suggestedProduct' : 'suggested';

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-2">{t('suggestedTitle')}</p>
      <ul className="flex flex-wrap gap-2">
        {keys.map((key) => {
          const label = t(`${ns}.${key}`);
          return (
            <li key={key}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onPick(label);
                }}
              >
                {label}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

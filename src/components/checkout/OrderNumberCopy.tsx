'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function OrderNumberCopy({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations('order.confirmation');
  const [copied, setCopied] = useState(false);
  return (
    <p className="flex items-center justify-center gap-2">
      <span className="font-mono text-lg font-semibold" data-testid="order-number">
        {orderNumber}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(orderNumber);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <Copy aria-hidden className="mr-1 size-4" />
        {copied ? t('copied') : t('copy')}
      </Button>
    </p>
  );
}

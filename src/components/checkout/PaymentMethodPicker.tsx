'use client';

import Image from 'next/image';
import type { PaymentMethod } from '@prisma/client';
import type { PaymentMethodDTO } from '@/features/payments';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const LOGO: Record<PaymentMethod, string> = {
  EVC_PLUS: '/payment-logos/evc-plus.svg',
  EDAHAB: '/payment-logos/edahab.svg',
  MPESA: '/payment-logos/mpesa.svg',
  TELEBIRR: '/payment-logos/telebirr.svg',
  CARD: '/payment-logos/visa.svg',
  COD: '/payment-logos/cod.svg',
};

export function PaymentMethodPicker({
  methods,
  value,
  onChange,
}: {
  methods: PaymentMethodDTO[];
  value: PaymentMethod | null;
  onChange: (m: PaymentMethod) => void;
}) {
  return (
    <RadioGroup
      value={value ?? ''}
      onValueChange={(v) => {
        onChange(v as PaymentMethod);
      }}
      className="space-y-2"
    >
      {methods.map((m) => (
        <label
          key={m.method}
          htmlFor={`pm-${m.method}`}
          className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 has-[:checked]:border-primary"
        >
          <RadioGroupItem id={`pm-${m.method}`} value={m.method} aria-label={m.displayName} />
          <Image
            src={LOGO[m.method]}
            alt=""
            role="presentation"
            width={48}
            height={30}
            sizes="48px"
            className="shrink-0"
          />
          <span className="min-w-0">
            <span className="block font-medium">{m.displayName}</span>
            {m.instructions !== null && (
              <span className="block text-sm text-muted-foreground">{m.instructions}</span>
            )}
          </span>
          {m.method === 'CARD' && (
            <Image
              src="/payment-logos/mastercard.svg"
              alt=""
              role="presentation"
              width={40}
              height={26}
              sizes="40px"
              className="ml-auto shrink-0"
            />
          )}
        </label>
      ))}
    </RadioGroup>
  );
}

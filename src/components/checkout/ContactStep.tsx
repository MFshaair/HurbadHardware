'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { saveCheckoutContact } from '@/features/checkout/actions';
import { saveCheckoutContactSchema } from '@/features/checkout/schemas';
import type { CheckoutSessionDTO, CheckoutStateDTO } from '@/features/checkout';
import { PhoneInput } from '@/components/forms/phone-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useStore } from '@/components/layout/store-context';

type Values = z.infer<typeof saveCheckoutContactSchema>;

export function ContactStep({
  session,
  onSaved,
}: {
  session: CheckoutSessionDTO;
  onSaved: (state: CheckoutStateDTO) => void;
}) {
  const t = useTranslations('checkout.contact');
  const tc = useTranslations('checkout');
  const { country } = useStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const form = useForm<Values>({
    resolver: zodResolver(saveCheckoutContactSchema),
    defaultValues: {
      name: session.contactName ?? '',
      phone: session.contactPhone ?? '',
      email: session.contactEmail ?? undefined,
      whatsappOptIn: session.whatsappOptIn,
    },
  });

  const onSubmit = (values: Values) => {
    setServerError(null);
    startTransition(async () => {
      const res = await saveCheckoutContact(values);
      if (res.ok) onSaved(res.data);
      else {
        setServerError(res.error.message);
        for (const [field, messages] of Object.entries(res.error.fieldErrors ?? {})) {
          form.setError(field as keyof Values, { message: messages[0] });
        }
      }
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <h3 className="sr-only">{t('title')}</h3>
      {serverError !== null && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm">
          {serverError}
        </p>
      )}

      <div>
        <label htmlFor="contact-name" className="mb-1 block text-sm font-medium">
          {t('name')}
        </label>
        <Input
          id="contact-name"
          autoComplete="name"
          placeholder={t('namePlaceholder')}
          aria-describedby={form.formState.errors.name ? 'contact-name-error' : undefined}
          {...form.register('name')}
        />
        {form.formState.errors.name && (
          <p id="contact-name-error" className="mt-1 text-sm text-destructive">
            {form.formState.errors.name.message}
          </p>
        )}
      </div>

      <PhoneInput
        label={t('phone')}
        hint={t('phoneHint')}
        defaultCountry={country}
        onChange={({ e164 }) => {
          form.setValue('phone', e164 ?? '', { shouldValidate: true });
        }}
        name="phone"
      />

      <div>
        <label htmlFor="contact-email" className="mb-1 block text-sm font-medium">
          {t('email')}
        </label>
        <Input
          id="contact-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          {...form.register('email', { setValueAs: (v: string) => (v === '' ? undefined : v) })}
        />
        <p className="mt-1 text-sm text-muted-foreground">{t('emailHint')}</p>
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id="wa-optin"
          checked={form.watch('whatsappOptIn')}
          onCheckedChange={(v) => {
            form.setValue('whatsappOptIn', v === true);
          }}
        />
        <label htmlFor="wa-optin" className="text-sm">
          {t('whatsappOptIn')}
        </label>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? tc('saving') : t('submit')}
      </Button>
    </form>
  );
}

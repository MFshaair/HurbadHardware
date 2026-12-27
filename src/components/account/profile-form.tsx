'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { z } from 'zod';
import { updateProfileSchema } from '@/features/users/schemas';
import { updateProfile } from '@/features/users/actions';
import type { UserDTO } from '@/features/users';
import { CURRENCY_CODES } from '@/lib/money';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Values = z.infer<typeof updateProfileSchema>;

const LOCALE_LABELS: Record<'en' | 'so', string> = { en: 'English', so: 'Soomaali' };

export function ProfileForm({ user }: { user: UserDTO }) {
  const t = useTranslations('account.settings');
  const tErrors = useTranslations('errors');
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      name: user.name ?? '',
      email: user.email ?? undefined,
      locale: user.locale,
      currency: user.currency,
    },
  });

  function onSubmit(values: Values): void {
    startTransition(async () => {
      const res = await updateProfile(values);
      if (res.ok) toast.success(t('saved'));
      else form.setError('root', { message: tErrors(res.error.code) });
    });
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="name">{t('name')}</Label>
        <Input id="name" {...form.register('name')} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">{t('email')}</Label>
        <Input id="email" type="email" {...form.register('email')} />
        <p className="text-xs text-ink-3 dark:text-on-dark-3">{t('emailHint')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="locale">{t('language')}</Label>
          <select
            id="locale"
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            {...form.register('locale')}
          >
            <option value="en">{LOCALE_LABELS.en}</option>
            <option value="so">{LOCALE_LABELS.so}</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="currency">{t('currency')}</Label>
          <select
            id="currency"
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            {...form.register('currency')}
          >
            {CURRENCY_CODES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
      {form.formState.errors.root ? (
        <p role="alert" className="text-sm text-danger">
          {form.formState.errors.root.message}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t('saving') : t('save')}
      </Button>
    </form>
  );
}

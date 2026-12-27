'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { NotificationChannel } from '@prisma/client';
import { updateProfile } from '@/features/users/actions';
import type { UserDTO } from '@/features/users';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export function NotificationPrefsForm({ user }: { user: UserDTO }) {
  const t = useTranslations('account.notifications');
  const tErrors = useTranslations('errors');
  const [state, setState] = useState(user);
  const [, startTransition] = useTransition();

  function patch(partial: Partial<UserDTO>): void {
    const previous = state;
    const next = { ...state, ...partial };
    setState(next);
    startTransition(async () => {
      const res = await updateProfile({
        preferredChannel: next.preferredChannel,
        whatsappOptIn: next.whatsappOptIn,
        smsOptIn: next.smsOptIn,
        emailOptIn: next.emailOptIn,
      });
      if (res.ok) toast.success(t('saved'));
      else {
        setState(previous);
        toast.error(tErrors(res.error.code));
      }
    });
  }

  return (
    <div className="space-y-8">
      <fieldset className="space-y-3">
        <legend className="font-medium">{t('channels')}</legend>
        <Row
          id="wa"
          label={t('whatsapp')}
          description={t('whatsappHint')}
          checked={state.whatsappOptIn}
          disabled={!user.phone}
          onChange={(v) => {
            patch({ whatsappOptIn: v });
          }}
        />
        <Row
          id="sms"
          label={t('sms')}
          description={t('smsHint')}
          checked={state.smsOptIn}
          disabled={!user.phone}
          onChange={(v) => {
            patch({ smsOptIn: v });
          }}
        />
        <Row
          id="email"
          label={t('email')}
          description={t('emailHint')}
          checked={state.emailOptIn}
          disabled={!user.email}
          onChange={(v) => {
            patch({ emailOptIn: v });
          }}
        />
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="font-medium">{t('preferred')}</legend>
        <RadioGroup
          value={state.preferredChannel}
          onValueChange={(v) => {
            patch({ preferredChannel: v as NotificationChannel });
          }}
          className="space-y-2"
        >
          {(['WHATSAPP', 'SMS', 'EMAIL'] as const).map((c) => (
            <div key={c} className="flex items-center gap-2">
              <RadioGroupItem id={`pref-${c}`} value={c} />
              <Label htmlFor={`pref-${c}`}>{t(c.toLowerCase() as 'whatsapp' | 'sms' | 'email')}</Label>
            </div>
          ))}
        </RadioGroup>
        <p className="text-xs text-ink-3 dark:text-on-dark-3">{t('preferredHint')}</p>
      </fieldset>
    </div>
  );
}

function Row({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div>
        <Label htmlFor={id} className="font-medium">
          {label}
        </Label>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">{description}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { CountryCode } from '@prisma/client';
import { confirmPhoneChange, requestPhoneChange } from '@/features/users/actions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { PhoneInput } from '@/components/forms/phone-input';
import { OtpInput } from '@/components/forms/otp-input';

export function PhoneChangeDialog({
  currentPhone,
  country,
}: {
  currentPhone: string | null;
  country: CountryCode;
}) {
  const t = useTranslations('account.settings');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState<{ e164: string | null; valid: boolean }>({
    e164: null,
    valid: false,
  });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send(): void {
    if (phone.e164 === null) return;
    const e164 = phone.e164;
    setError(null);
    startTransition(async () => {
      const res = await requestPhoneChange({ phone: e164 });
      if (res.ok) setStep('code');
      else setError(tErrors(res.error.code));
    });
  }

  function confirm(enteredCode: string): void {
    if (phone.e164 === null) return;
    const e164 = phone.e164;
    setError(null);
    startTransition(async () => {
      const res = await confirmPhoneChange({ phone: e164, code: enteredCode });
      if (res.ok) {
        setOpen(false);
        setStep('phone');
        setCode('');
        router.refresh();
      } else {
        setError(tErrors(res.error.code));
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setStep('phone');
          setError(null);
          setCode('');
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">{currentPhone ? t('changePhone') : t('addPhone')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('changePhoneTitle')}</DialogTitle>
        </DialogHeader>
        {step === 'phone' ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('changePhoneBody')}</p>
            <PhoneInput label={t('newPhone')} defaultCountry={country} onChange={setPhone} name="new-phone" />
            {error !== null ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Button onClick={send} disabled={pending || !phone.valid || phone.e164 === null}>
              {t('sendCode')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-ink-2 dark:text-on-dark-2">
              {t('enterCode', { phone: phone.e164 ?? '' })}
            </p>
            <OtpInput
              label={t('newPhone')}
              length={6}
              onChange={setCode}
              onComplete={confirm}
              error={error ?? undefined}
              disabled={pending}
            />
            <Button
              onClick={() => {
                confirm(code);
              }}
              disabled={pending || code.length !== 6}
            >
              {t('confirmPhone')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

'use client';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { CountryCode } from '@prisma/client';
import { submitContact } from '@/features/contact';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PhoneInput } from '@/components/forms/phone-input';

type FieldErrors = Record<string, string[] | undefined>;

export function ContactForm({ country }: { country: CountryCode }) {
  const t = useTranslations('contact');
  const tErrors = useTranslations('errors');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState<{ e164: string | null; valid: boolean }>({
    e164: null,
    valid: false,
  });
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (phone.e164 === null) return;
    setError(null);
    setFieldErrors({});
    setSent(false);
    startTransition(async () => {
      const result = await submitContact({
        name,
        phone: phone.e164 ?? '',
        email: email || undefined,
        subject,
        message,
      });
      if (result.ok) {
        setSent(true);
        setName('');
        setPhone({ e164: null, valid: false });
        setEmail('');
        setSubject('');
        setMessage('');
        return;
      }
      setFieldErrors(result.error.fieldErrors ?? {});
      setError(tErrors(result.error.code));
    });
  }

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      {sent && (
        <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-success">
          {t('success')}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
          {error}
        </p>
      )}

      <div className="space-y-1.5">
        <label htmlFor="contact-name" className="text-sm font-medium">
          {t('name')}
        </label>
        <Input
          id="contact-name"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          required
          maxLength={80}
          aria-invalid={Boolean(fieldErrors.name)}
        />
      </div>

      <PhoneInput label={t('phone')} defaultCountry={country} onChange={setPhone} name="phone" />

      <div className="space-y-1.5">
        <label htmlFor="contact-email" className="text-sm font-medium">
          {t('email')}
        </label>
        <Input
          id="contact-email"
          name="email"
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          maxLength={200}
          aria-invalid={Boolean(fieldErrors.email)}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-subject" className="text-sm font-medium">
          {t('subject')}
        </label>
        <Input
          id="contact-subject"
          name="subject"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
          }}
          required
          maxLength={120}
          aria-invalid={Boolean(fieldErrors.subject)}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-message" className="text-sm font-medium">
          {t('message')}
        </label>
        <Textarea
          id="contact-message"
          name="message"
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
          }}
          required
          rows={6}
          minLength={10}
          maxLength={2000}
          aria-invalid={Boolean(fieldErrors.message)}
        />
        {fieldErrors.message && <p className="text-sm text-danger">{fieldErrors.message[0]}</p>}
      </div>

      <Button type="submit" disabled={pending || !phone.valid}>
        {pending ? t('sending') : t('send')}
      </Button>
    </form>
  );
}

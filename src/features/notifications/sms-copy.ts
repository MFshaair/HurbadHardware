import IntlMessageFormat from 'intl-messageformat';
import type { Locale, NotificationTemplateKey } from '@prisma/client';
import en from '../../../messages/en.json';
import so from '../../../messages/so.json';

const MESSAGES: Record<Locale, Record<string, string>> = {
  en: (en as { sms: Record<string, string> }).sms,
  so: (so as { sms: Record<string, string> }).sms,
};

export function renderSms(
  key: NotificationTemplateKey,
  vars: Record<string, string | number>,
  locale: Locale,
): string {
  const pattern = MESSAGES[locale][key] ?? MESSAGES.en[key];
  if (!pattern) throw new Error(`Missing sms.${key} in messages/${locale}.json`);
  return new IntlMessageFormat(pattern, locale === 'so' ? 'so' : 'en').format(vars) as string;
}

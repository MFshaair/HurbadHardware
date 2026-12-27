import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P, APP_URL } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  date: string;
}

export default function AccountDeletionEmail({ locale, date }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.deletion(date)}
      heading={t.deletion(date)}
      cta={{ label: t.signIn, href: `${APP_URL}/${locale}/sign-in` }}
    >
      <P>{t.ignore}</P>
    </EmailLayout>
  );
}

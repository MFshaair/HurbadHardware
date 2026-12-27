import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  url: string;
}

export default function MagicLinkEmail({ locale, url }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.magicLink}
      heading={t.signIn}
      cta={{ label: t.signIn, href: url }}
    >
      <P>{t.magicLink}</P>
      <P>{t.ignore}</P>
    </EmailLayout>
  );
}

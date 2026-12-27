import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  name: string;
  itemCount: number | string;
  cartUrl: string;
}

export default function CartAbandonedEmail({ locale, name, itemCount, cartUrl }: Props) {
  const t = emailCopy(locale);
  const count = Number(itemCount);
  return (
    <EmailLayout
      locale={locale}
      preview={t.cartAbandoned(name, count)}
      heading={t.cartAbandoned(name, count)}
      cta={{ label: t.finishOrder, href: cartUrl }}
    >
      <P>{t.finishOrder}</P>
    </EmailLayout>
  );
}

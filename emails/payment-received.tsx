import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, Mono, P, APP_URL } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  amount: string;
  method: string;
  reference: string;
}

export default function PaymentReceivedEmail({ locale, orderNumber, amount, method, reference }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.paymentReceived(amount, method, reference)}
      heading={t.greeting()}
      cta={{ label: t.viewOrder, href: `${APP_URL}/${locale}/account/orders/${orderNumber}` }}
    >
      <P>
        <Mono>{orderNumber}</Mono>
      </P>
      <P>{t.paymentReceived(amount, method, reference)}</P>
    </EmailLayout>
  );
}

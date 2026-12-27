import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, Mono, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  retryUrl: string;
}

export default function PaymentFailedEmail({ locale, orderNumber, retryUrl }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.paymentFailed(orderNumber)}
      heading={t.paymentFailed(orderNumber)}
      cta={{ label: t.retryPayment, href: retryUrl }}
    >
      <P>
        <Mono>{orderNumber}</Mono>
      </P>
    </EmailLayout>
  );
}

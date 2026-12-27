import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  reviewUrl: string;
}

export default function OrderDeliveredEmail({ locale, orderNumber, reviewUrl }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.delivered(orderNumber)}
      heading={t.delivered(orderNumber)}
      cta={{ label: t.leaveReview, href: reviewUrl }}
    >
      <P>{t.reviewRequest(orderNumber)}</P>
    </EmailLayout>
  );
}

import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, Mono, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  carrier: string;
  trackingNumber: string;
  trackUrl: string;
}

export default function OrderShippedEmail({ locale, orderNumber, carrier, trackingNumber, trackUrl }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.shipped(orderNumber, carrier, trackingNumber)}
      heading={t.shipped(orderNumber, carrier, trackingNumber)}
      cta={{ label: t.trackOrder, href: trackUrl }}
    >
      <P>
        <Mono>{trackingNumber}</Mono>
      </P>
    </EmailLayout>
  );
}

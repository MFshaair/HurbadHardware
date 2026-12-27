import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  supportWhatsapp: string;
}

export default function OrderOutForDeliveryEmail({ locale, orderNumber, supportWhatsapp }: Props) {
  const t = emailCopy(locale);
  const wa = `https://wa.me/${supportWhatsapp.replace(/\D/g, '')}`;
  return (
    <EmailLayout
      locale={locale}
      preview={t.outForDelivery(orderNumber)}
      heading={t.outForDelivery(orderNumber)}
      cta={{ label: 'WhatsApp', href: wa }}
    >
      <P>{t.chatWhatsapp(supportWhatsapp)}</P>
    </EmailLayout>
  );
}

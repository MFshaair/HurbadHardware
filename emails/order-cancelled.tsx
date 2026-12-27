import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  reason: string;
}

export default function OrderCancelledEmail({ locale, orderNumber, reason }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.cancelled(orderNumber, reason)}
      heading={t.cancelled(orderNumber, reason)}
    >
      <P>{t.chatWhatsapp(process.env.SUPPORT_WHATSAPP_E164 ?? '')}</P>
    </EmailLayout>
  );
}

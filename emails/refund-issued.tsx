import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  orderNumber: string;
  amount: string;
  method: string;
}

export default function RefundIssuedEmail({ locale, orderNumber, amount, method }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.refund(amount, orderNumber, method)}
      heading={t.refund(amount, orderNumber, method)}
    >
      <P>{t.chatWhatsapp(process.env.SUPPORT_WHATSAPP_E164 ?? '')}</P>
    </EmailLayout>
  );
}

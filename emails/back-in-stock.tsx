import * as React from 'react';
import type { Locale } from '@prisma/client';
import { EmailLayout, P } from './components/layout';
import { emailCopy } from './components/i18n';

interface Props {
  locale: Locale;
  productName: string;
  productUrl: string;
}

export default function BackInStockEmail({ locale, productName, productUrl }: Props) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.backInStock(productName)}
      heading={t.backInStock(productName)}
      cta={{ label: t.viewProduct, href: productUrl }}
    >
      <P>{productName}</P>
    </EmailLayout>
  );
}

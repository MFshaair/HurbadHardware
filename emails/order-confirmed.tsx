import * as React from 'react';
import { Column, Row, Section, Text } from 'react-email';
import type { Locale } from '@prisma/client';
import { EmailLayout, Mono, P } from './components/layout';
import { emailCopy } from './components/i18n';

export interface OrderEmailItem {
  name: string;
  variantLabel: string;
  quantity: number;
  lineTotal: string;
}

export interface OrderConfirmedEmailProps {
  locale: Locale;
  orderNumber: string;
  name: string;
  total: string;
  trackUrl: string;
  items?: OrderEmailItem[];
}

export default function OrderConfirmedEmail({
  locale,
  orderNumber,
  name,
  total,
  trackUrl,
  items = [],
}: OrderConfirmedEmailProps) {
  const t = emailCopy(locale);
  return (
    <EmailLayout
      locale={locale}
      preview={t.orderConfirmedIntro(orderNumber)}
      heading={t.greeting(name)}
      cta={{ label: t.trackOrder, href: trackUrl }}
    >
      <P>{t.orderConfirmedIntro(orderNumber)}</P>
      <P>
        <Mono>{orderNumber}</Mono>
      </P>
      {items.length > 0 ? (
        <Section className="border-line mt-4 rounded-[10px] border border-solid p-4">
          <Row>
            <Column className="text-ink2 text-[12px] font-semibold uppercase">{t.item}</Column>
            <Column className="text-ink2 w-[48px] text-right text-[12px] font-semibold uppercase">
              {t.qty}
            </Column>
            <Column className="text-ink2 w-[110px] text-right text-[12px] font-semibold uppercase">
              {t.total}
            </Column>
          </Row>
          {items.map((item, i) => (
            <Row key={i} className="border-line border-t border-solid">
              <Column>
                <Text className="m-0 py-2 text-[14px] text-ink">{item.name}</Text>
                <Text className="text-ink2 m-0 pb-2 text-[12px]">{item.variantLabel}</Text>
              </Column>
              <Column className="w-[48px] text-right text-[14px] text-ink">{item.quantity}</Column>
              <Column className="w-[110px] text-right text-[14px] text-ink">{item.lineTotal}</Column>
            </Row>
          ))}
          <Row className="border-line border-t border-solid">
            <Column>
              <Text className="m-0 pt-3 text-[14px] font-semibold text-ink">{t.orderTotal}</Text>
            </Column>
            <Column className="w-[48px]" />
            <Column className="w-[110px] text-right">
              <Text className="m-0 pt-3 text-[16px] font-bold text-ink">{total}</Text>
            </Column>
          </Row>
        </Section>
      ) : (
        <P>
          {t.orderTotal}: <strong>{total}</strong>
        </P>
      )}
    </EmailLayout>
  );
}

OrderConfirmedEmail.PreviewProps = {
  locale: 'en',
  orderNumber: 'HH-260910-ABCDE',
  name: 'Cabdi',
  total: '$1,299.00',
  trackUrl: 'https://hurbad.example/en/track',
  items: [
    { name: 'Samsung Galaxy S25', variantLabel: 'Black / 256 GB', quantity: 1, lineTotal: '$1,299.00' },
  ],
} satisfies OrderConfirmedEmailProps;

import * as React from 'react';
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Hr,
  Link,
  Preview,
  Section,
  Text,
  Button,
  Tailwind,
} from 'react-email';
import type { Locale } from '@prisma/client';
import { emailCopy } from './i18n';

export interface EmailLayoutProps {
  locale: Locale;
  preview: string;
  heading: string;
  children: React.ReactNode;
  cta?: { label: string; href: string };
}

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://hurbad.example';
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? 'support@hurbad.example';

/**
 * 10 §1 brand tokens (src/app/globals.css --color-*), not the phase plan's invented navy/amber
 * palette: this app has a single orange primary and no separate "accent", so the CTA button
 * reuses brand/onBrand (on-primary text) for the same AA-contrast guarantee the site itself relies on.
 */
const EMAIL_COLORS = {
  bg: '#fbfaf6',
  surface: '#ffffff',
  ink: '#0f0f10',
  ink2: '#3d3d42',
  line: '#e6e3db',
  brand: '#ff7417',
  onBrand: '#1a0c02',
};

export function EmailLayout({ locale, preview, heading, children, cta }: EmailLayoutProps) {
  const t = emailCopy(locale);
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{preview}</Preview>
      <Tailwind config={{ theme: { extend: { colors: EMAIL_COLORS } } }}>
        <Body className="bg-bg m-0 p-0 font-sans text-ink">
          <Container className="bg-surface mx-auto my-6 w-full max-w-[560px] rounded-[16px] p-8">
            <Section>
              <Link href={`${APP_URL}/${locale}`} className="text-brand no-underline">
                <Heading as="h1" className="text-brand m-0 text-[20px] font-bold">
                  {t.brand}
                </Heading>
              </Link>
              <Text className="text-ink2 m-0 mt-1 text-[12px]">{t.tagline}</Text>
            </Section>
            <Hr className="border-line my-6" />
            <Heading as="h2" className="m-0 mb-3 text-[22px] font-bold text-ink">
              {heading}
            </Heading>
            {children}
            {cta ? (
              <Section className="mt-6">
                <Button
                  href={cta.href}
                  className="bg-brand text-onBrand rounded-[10px] px-5 py-3 text-[14px] font-semibold no-underline"
                >
                  {cta.label}
                </Button>
              </Section>
            ) : null}
            <Hr className="border-line my-6" />
            <Text className="text-ink2 m-0 text-[12px] leading-5">{t.footer}</Text>
            <Text className="text-ink2 m-0 text-[12px] leading-5">
              <Link href={`mailto:${SUPPORT_EMAIL}`} className="text-ink2 underline">
                {SUPPORT_EMAIL}
              </Link>
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return <Text className="m-0 mb-3 text-[15px] leading-6 text-ink">{children}</Text>;
}

export function Mono({ children }: { children: React.ReactNode }) {
  return <span style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>{children}</span>;
}

import IntlMessageFormat from 'intl-messageformat';
import type { Locale, NotificationTemplateKey } from '@prisma/client';
import en from '../../messages/en.json';
import so from '../../messages/so.json';

type Subjects = Record<string, string>;
const SUBJECTS: Record<Locale, Subjects> = {
  en: (en as { email: { subject: Subjects } }).email.subject,
  so: (so as { email: { subject: Subjects } }).email.subject,
};

export function emailSubject(
  key: NotificationTemplateKey,
  vars: Record<string, string | number>,
  locale: Locale,
): string {
  const pattern = SUBJECTS[locale][key] ?? SUBJECTS.en[key] ?? key;
  return new IntlMessageFormat(pattern, locale === 'so' ? 'so' : 'en').format(vars) as string;
}

export const COPY = {
  en: {
    brand: 'Hurbad Hardware',
    tagline: 'Premium electronics for the Horn of Africa',
    greeting: (name?: string) => (name ? `Thank you, ${name}!` : 'Thank you!'),
    orderConfirmedIntro: (n: string) =>
      `Your order ${n} is confirmed. We will let you know as soon as it ships.`,
    items: 'Items',
    item: 'Item',
    qty: 'Qty',
    total: 'Total',
    orderTotal: 'Order total',
    trackOrder: 'Track your order',
    viewOrder: 'View order',
    paymentReceived: (amount: string, method: string, ref: string) =>
      `We received your payment of ${amount} via ${method}. Reference: ${ref}.`,
    paymentFailed: (n: string) =>
      `The payment for order ${n} was not completed. You can try again using the button below.`,
    retryPayment: 'Try again',
    shipped: (n: string, carrier: string, tracking: string) =>
      `Order ${n} has shipped with ${carrier}. Tracking number: ${tracking}.`,
    outForDelivery: (n: string) => `Order ${n} is out for delivery today. Please keep your phone nearby.`,
    chatWhatsapp: (num: string) => `Questions? Message us on WhatsApp: ${num}`,
    delivered: (n: string) => `Order ${n} was delivered. We hope you enjoy your purchase.`,
    leaveReview: 'Write a review',
    cancelled: (n: string, reason: string) =>
      `Order ${n} has been cancelled. Reason: ${reason}. Any payment made will be refunded.`,
    refund: (amount: string, n: string, method: string) =>
      `A refund of ${amount} for order ${n} has been issued via ${method}. Please allow 1–5 business days.`,
    backInStock: (p: string) => `${p} is back in stock. Get it before it sells out.`,
    viewProduct: 'View product',
    cartAbandoned: (name: string, count: number) =>
      `Hi ${name}, you left ${count} item${count === 1 ? '' : 's'} in your cart.`,
    finishOrder: 'Finish your order',
    reviewRequest: (n: string) => `How was your order ${n}? A quick review helps other shoppers.`,
    magicLink: 'Click the button below to sign in. The link is valid for 15 minutes and can be used once.',
    signIn: 'Sign in',
    ignore: 'If you did not request this, you can ignore this email.',
    deletion: (date: string) =>
      `Your account deletion is scheduled for ${date}. Sign in before then to cancel it. Your orders will be kept with anonymised details.`,
    footer: 'You are receiving this email because of activity on your Hurbad Hardware account.',
  },
  so: {
    brand: 'Hurbad Hardware',
    tagline: 'Elektarooniga tayada sare leh ee Geeska Afrika',
    greeting: (name?: string) => (name ? `Mahadsanid, ${name}!` : 'Mahadsanid!'),
    orderConfirmedIntro: (n: string) =>
      `Dalabkaaga ${n} waa la xaqiijiyay. Waxaan kuu soo sheegi doonnaa marka la diro.`,
    items: 'Alaabta',
    item: 'Shay',
    qty: 'Tiro',
    total: 'Wadar',
    orderTotal: 'Wadarta dalabka',
    trackOrder: 'Raac dalabkaaga',
    viewOrder: 'Eeg dalabka',
    paymentReceived: (amount: string, method: string, ref: string) =>
      `Waxaan helnay lacagtaada ${amount} iyadoo la adeegsanayo ${method}. Tixraac: ${ref}.`,
    paymentFailed: (n: string) =>
      `Lacag bixinta dalabka ${n} lama dhammaystirin. Badhanka hoose ka isku day mar kale.`,
    retryPayment: 'Isku day mar kale',
    shipped: (n: string, carrier: string, tracking: string) =>
      `Dalabka ${n} waa la diray iyadoo la adeegsanayo ${carrier}. Lambarka raadraaca: ${tracking}.`,
    outForDelivery: (n: string) => `Dalabka ${n} maanta waa la keenayaa. Fadlan taleefankaaga ha ka fogaan.`,
    chatWhatsapp: (num: string) => `Su'aal ma qabtaa? WhatsApp nagala soo xiriir: ${num}`,
    delivered: (n: string) => `Dalabka ${n} waa la gaarsiiyay. Waxaan rajaynaynaa inaad ku raaxaysato.`,
    leaveReview: 'Qor faallo',
    cancelled: (n: string, reason: string) =>
      `Dalabka ${n} waa la joojiyay. Sababta: ${reason}. Lacag kasta oo la bixiyay waa la soo celin doonaa.`,
    refund: (amount: string, n: string, method: string) =>
      `Lacag celin dhan ${amount} oo dalabka ${n} ah ayaa la bixiyay iyadoo la adeegsanayo ${method}. Fadlan sug 1–5 maalmood shaqo.`,
    backInStock: (p: string) => `${p} ayaa dib u yimid. Hel ka hor intaanu dhammaan.`,
    viewProduct: 'Eeg alaabta',
    cartAbandoned: (name: string, count: number) =>
      `Salaan ${name}, waxaad kaga tagtay ${count} shay gaadhigaaga.`,
    finishOrder: 'Dhammee dalabkaaga',
    reviewRequest: (n: string) => `Sidee ahaa dalabkaaga ${n}? Faallo kooban waxay caawisaa dadka kale.`,
    magicLink:
      'Riix badhanka hoose si aad u gasho. Xiriirku wuxuu shaqeynayaa 15 daqiiqo, halmarna la isticmaali karaa.',
    signIn: 'Gal',
    ignore: 'Haddii aadan codsan, iska daa emailkan.',
    deletion: (date: string) =>
      `Tirtiridda akoonkaaga waxaa la qorsheeyay ${date}. Ka hor gal si aad u joojiso. Dalabyadaada waa la hayn doonaa iyadoo faahfaahintu qarsoon tahay.`,
    footer: 'Emailkan waxaad u heshay hawl ka dhacday akoonkaaga Hurbad Hardware.',
  },
} as const;

export type EmailCopy = (typeof COPY)['en'];
export function emailCopy(locale: Locale): EmailCopy {
  return COPY[locale] as EmailCopy;
}

import { sendPlainEmail } from '@/features/notifications/channels/email';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import type { ContactInput } from './schemas';

export async function submitContactMessage(input: ContactInput, ip: string): Promise<void> {
  const body = [
    `Name: ${input.name}`,
    `Phone: ${input.phone}`,
    `Email: ${input.email ?? '—'}`,
    `IP: ${ip}`,
    '',
    input.message,
  ].join('\n');

  await sendPlainEmail(env.SUPPORT_EMAIL, `[Contact] ${input.subject}`, body, input.email);
  // 11-security.md §8: never log a full phone — logger.info's own redact() masks the `phone` key.
  logger.info('contact message forwarded to support', { phone: input.phone });
}

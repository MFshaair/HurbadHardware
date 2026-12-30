import { describe, expect, it } from 'vitest';
import { contactSchema } from '@/features/contact/schemas';

const valid = {
  name: 'Ayaan Hersi',
  phone: '+252612345678',
  subject: 'Warranty question',
  message: 'Is the S25 warranty valid in Kenya?',
};

describe('contactSchema', () => {
  it('accepts a valid submission without an email', () => {
    expect(contactSchema.parse(valid).email).toBeUndefined();
  });

  it('lowercases the email', () => {
    expect(contactSchema.parse({ ...valid, email: 'A@B.COM' }).email).toBe('a@b.com');
  });

  it('rejects an invalid phone number', () => {
    expect(contactSchema.safeParse({ ...valid, phone: '0612345678' }).success).toBe(false);
  });

  it('requires a message of 10..2000 characters', () => {
    expect(contactSchema.safeParse({ ...valid, message: 'too short' }).success).toBe(false);
    expect(contactSchema.safeParse({ ...valid, message: 'a'.repeat(2001) }).success).toBe(false);
  });
});

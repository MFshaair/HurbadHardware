import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createUser } from '../../fixtures/factories';

const { requestOtp, verifyOtp } = vi.hoisted(() => ({ requestOtp: vi.fn(), verifyOtp: vi.fn() }));
vi.mock('@/features/auth/otp', () => ({ requestOtp, verifyOtp }));

import {
  updateProfileService,
  requestPhoneChangeService,
  confirmPhoneChangeService,
} from '@/features/users/service';

describe('updateProfileService', () => {
  beforeEach(truncateAll);

  it('updates name, email, locale, currency and channel preferences', async () => {
    const me = await createUser({ name: 'Old', locale: 'en', currency: 'USD' });
    const dto = await updateProfileService(me.id, {
      name: 'Cabdi',
      email: 'Cabdi@Example.COM',
      locale: 'so',
      currency: 'KES',
      preferredChannel: 'SMS',
      whatsappOptIn: false,
      smsOptIn: true,
      emailOptIn: true,
    });
    expect(dto).toMatchObject({
      name: 'Cabdi',
      email: 'cabdi@example.com',
      locale: 'so',
      currency: 'KES',
      preferredChannel: 'SMS',
      whatsappOptIn: false,
    });
  });

  it('rejects an email already used by someone else', async () => {
    await createUser({ email: 'taken@example.com' });
    const me = await createUser();
    await expect(updateProfileService(me.id, { email: 'taken@example.com' })).rejects.toMatchObject({
      code: 'EMAIL_ALREADY_USED',
    });
  });
});

describe('phone change service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    return truncateAll();
  });

  it('issues an OTP to the new number and swaps the phone only after verification (A4)', async () => {
    const me = await createUser({ phone: '+252612345678' });
    requestOtp.mockResolvedValue({ channelUsed: 'SMS', resendAfterSeconds: 60 });
    const req = await requestPhoneChangeService(me.id, '0612349999', '127.0.0.1');
    expect(req).toMatchObject({ channelUsed: 'SMS' });
    expect(requestOtp).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '+252612349999', channel: 'WHATSAPP', ip: '127.0.0.1' }),
    );
    expect((await db.user.findUniqueOrThrow({ where: { id: me.id } })).phone).toBe('+252612345678');

    verifyOtp.mockRejectedValue(Object.assign(new Error('bad code'), { code: 'OTP_INVALID' }));
    await expect(confirmPhoneChangeService(me.id, '0612349999', '000000')).rejects.toMatchObject({
      code: 'OTP_INVALID',
    });

    verifyOtp.mockResolvedValue({ phone: '+252612349999', channel: 'SMS' });
    const dto = await confirmPhoneChangeService(me.id, '0612349999', '123456');
    expect(dto.phone).toBe('+252612349999');
    const row = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    expect(row.phoneVerified).not.toBeNull();
  });

  it('rejects a number already owned by another account', async () => {
    await createUser({ phone: '+252612340000' });
    const me = await createUser({ phone: '+252612345678' });
    await expect(requestPhoneChangeService(me.id, '+252612340000', '127.0.0.1')).rejects.toMatchObject({
      code: 'PHONE_ALREADY_USED',
    });
    expect(requestOtp).not.toHaveBeenCalled();
  });
});

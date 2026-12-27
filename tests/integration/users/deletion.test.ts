import { beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import { fakeMessages, resetFakeMessages } from '../../fakes/fake-channel';
import {
  cancelAccountDeletion,
  requestAccountDeletionService,
  scrubDeletedUsers,
} from '@/features/users/service';

describe('requestAccountDeletionService', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('stamps deletionRequestedAt, bumps sessionVersion and emails the scheduled date', async () => {
    const user = await createUser({
      email: 'cabdi@example.com',
      emailOptIn: true,
      preferredChannel: 'EMAIL',
    });
    await requestAccountDeletionService(user.id);
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.deletionRequestedAt).not.toBeNull();
    expect(row.sessionVersion).toBe(user.sessionVersion + 1);
    expect(fakeMessages()[0]).toMatchObject({ templateKey: 'ACCOUNT_DELETION_SCHEDULED', channel: 'EMAIL' });
    expect(String(fakeMessages()[0]!.vars.date)).toMatch(/\d{4}/);
  });

  it('is idempotent — a second request keeps the original date', async () => {
    const user = await createUser({ email: 'a@b.co' });
    await requestAccountDeletionService(user.id);
    const first = (await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletionRequestedAt;
    await requestAccountDeletionService(user.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletionRequestedAt).toEqual(first);
  });
});

describe('cancelAccountDeletion', () => {
  beforeEach(truncateAll);

  it('clears the request (F11: signing in within 30 days cancels)', async () => {
    const user = await createUser({ deletionRequestedAt: new Date() });
    await cancelAccountDeletion(user.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletionRequestedAt).toBeNull();
  });
});

describe('scrubDeletedUsers', () => {
  beforeEach(truncateAll);

  it('scrubs users requested more than 30 days ago and anonymises their orders (03 §5)', async () => {
    const user = await createUser({
      name: 'Cabdi Xasan',
      email: 'cabdi@example.com',
      phone: '+252612345678',
      image: 'https://x/a.png',
      deletionRequestedAt: new Date(Date.now() - 31 * 86_400_000),
    });
    await db.address.create({
      data: { userId: user.id, fullName: 'Cabdi', phone: '+252612345678', country: 'SO', city: 'Mogadishu' },
    });
    const order = await createOrder({
      status: 'DELIVERED',
      userId: user.id,
      contactName: 'Cabdi Xasan',
      contactPhone: '+252612345678',
      contactEmail: 'cabdi@example.com',
    });

    expect(await scrubDeletedUsers()).toEqual({ scrubbed: 1 });

    const scrubbed = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(scrubbed).toMatchObject({ name: 'Deleted user', email: null, phone: null, image: null });
    expect(scrubbed.deletedAt).not.toBeNull();
    expect(await db.address.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.wishlistItem.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.stockAlert.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.assistantConversation.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.account.count({ where: { userId: user.id } })).toBe(0);

    const kept = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(kept.contactName).toBe('Deleted user');
    expect(kept.contactEmail).toBeNull();
    expect(kept.contactPhone).toBe(createHash('sha256').update('+252612345678').digest('hex').slice(0, 8));
    expect(kept.shippingAddress).toEqual({ redacted: true });
  });

  it('leaves a user whose request is younger than 30 days alone', async () => {
    await createUser({ deletionRequestedAt: new Date(Date.now() - 5 * 86_400_000) });
    expect(await scrubDeletedUsers()).toEqual({ scrubbed: 0 });
  });

  it('does not scrub twice', async () => {
    await createUser({ deletionRequestedAt: new Date(Date.now() - 31 * 86_400_000) });
    await scrubDeletedUsers();
    expect(await scrubDeletedUsers()).toEqual({ scrubbed: 0 });
  });
});

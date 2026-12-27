import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { getUserPreferences, setUserCountry, setUserCurrency } from '@/features/users/preferences';
import { createUser } from '../../fixtures/factories';
import { truncateAll } from '../truncate';

describe('user preferences', () => {
  beforeEach(truncateAll);

  it('persists the preferred currency', async () => {
    const user = await createUser({ currency: 'USD' });
    await setUserCurrency(user.id, 'KES');
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).currency).toBe('KES');
  });

  it('persists the preferred country', async () => {
    const user = await createUser({ country: 'SO' });
    await setUserCountry(user.id, 'UG');
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).country).toBe('UG');
  });

  it('getUserPreferences returns the stored triple and null for an unknown id', async () => {
    const user = await createUser({ currency: 'ETB', country: 'ET', locale: 'so' });
    expect(await getUserPreferences(user.id)).toEqual({ locale: 'so', currency: 'ETB', country: 'ET' });
    expect(await getUserPreferences('nobody')).toBeNull();
  });

  it('setUserCurrency on a deleted user does not throw', async () => {
    const user = await createUser({});
    await db.user.delete({ where: { id: user.id } });
    await expect(setUserCurrency(user.id, 'KES')).resolves.toBeUndefined();
  });
});

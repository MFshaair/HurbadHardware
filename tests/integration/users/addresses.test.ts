import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createUser } from '../../fixtures/factories';
import {
  deleteAddressService,
  listAddressesService,
  setDefaultAddressService,
  upsertAddressService,
} from '@/features/users/service';
import { upsertAddressSchema } from '@/features/users/schemas';

const input = {
  fullName: 'Cabdi Xasan',
  phone: '+252612345678',
  country: 'SO' as const,
  city: 'Mogadishu',
  district: 'Hodan',
  street: null,
  landmark: 'Near Peace Hotel',
  directions: null,
};

describe('address service', () => {
  beforeEach(truncateAll);

  it('creates, lists, updates and deletes an address', async () => {
    const me = await createUser();
    const created = await upsertAddressService(me.id, upsertAddressSchema.parse(input));
    expect(created).toHaveLength(1);
    const id = created[0]!.id;

    const updated = await upsertAddressService(
      me.id,
      upsertAddressSchema.parse({ ...input, id, label: 'Home' }),
    );
    expect(updated[0]!.label).toBe('Home');
    expect(await db.address.count({ where: { userId: me.id } })).toBe(1);

    expect(await listAddressesService(me.id)).toHaveLength(1);
    await deleteAddressService(me.id, id);
    expect(await db.address.count({ where: { userId: me.id } })).toBe(0);
  });

  it('makes the first address default and moves the default exclusively', async () => {
    const me = await createUser();
    const a = await upsertAddressService(me.id, upsertAddressSchema.parse(input));
    expect(a[0]!.isDefault).toBe(true);
    const b = await upsertAddressService(me.id, upsertAddressSchema.parse({ ...input, city: 'Hargeisa' }));
    const second = b.find((x) => x.city === 'Hargeisa');
    expect(second).toBeDefined();
    await setDefaultAddressService(me.id, second!.id);
    const rows = await db.address.findMany({ where: { userId: me.id } });
    expect(rows.filter((r) => r.isDefault)).toHaveLength(1);
    expect(rows.find((r) => r.isDefault)!.id).toBe(second!.id);
  });

  it('rejects a phone that is not a valid E.164 number at the schema layer', () => {
    // addressInputSchema (checkout/schemas.ts) validates E.164 directly via libphonenumber-js —
    // the client-side PhoneInput component is what produces a normalised E.164 string before
    // this is ever submitted, so there is no second server-side normalisation step here.
    expect(() => upsertAddressSchema.parse({ ...input, phone: '12' })).toThrow();
  });

  it('refuses to touch another user address (IDOR)', async () => {
    const me = await createUser();
    const other = await createUser();
    const theirs = await db.address.create({
      data: {
        userId: other.id,
        fullName: 'X',
        phone: '+252612345000',
        country: 'SO',
        city: 'Mogadishu',
      },
    });
    await expect(
      upsertAddressService(me.id, upsertAddressSchema.parse({ ...input, id: theirs.id })),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(deleteAddressService(me.id, theirs.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(setDefaultAddressService(me.id, theirs.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await db.address.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({
      fullName: 'X',
    });
  });
});

'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';
import { createAction } from '@/lib/action';
import { COOKIES, PREFERENCE_COOKIE_OPTIONS } from '@/lib/cookies';
import { db } from '@/lib/db';
import { defaultCurrencyForCountry } from '@/lib/geo';
import {
  addressIdSchema,
  confirmPhoneChangeSchema,
  listAddressesSchema,
  requestAccountDeletionSchema,
  requestPhoneChangeSchema,
  updateProfileSchema,
  upsertAddressSchema,
} from './schemas';
import {
  confirmPhoneChangeService,
  deleteAddressService,
  listAddressesService,
  requestAccountDeletionService,
  requestPhoneChangeService,
  setDefaultAddressService,
  updateProfileService,
  upsertAddressService,
} from './service';

const schema = z.object({
  country: z.enum(['SO', 'KE', 'ET', 'DJ', 'UG']),
  /** F10: the UI asks "Switch currency to KES?" and passes the answer. */
  alsoSwitchCurrency: z.boolean().default(false),
});

export const setCountryPreference = createAction({
  schema,
  auth: 'public',
  handler: async (input, ctx) => {
    const jar = await cookies();
    jar.set(COOKIES.country, input.country, PREFERENCE_COOKIE_OPTIONS);
    const currency = defaultCurrencyForCountry(input.country);
    if (input.alsoSwitchCurrency) jar.set(COOKIES.currency, currency, PREFERENCE_COOKIE_OPTIONS);
    if (ctx.userId) {
      await db.user.update({
        where: { id: ctx.userId },
        data: { country: input.country, ...(input.alsoSwitchCurrency ? { currency } : {}) },
      });
    }
    return { suggestedCurrency: currency };
  },
});

export const requestAccountDeletion = createAction({
  schema: requestAccountDeletionSchema,
  auth: 'user',
  handler: async (_input, ctx) => {
    // `auth: 'user'` guarantees ctx.userId; the assertion keeps strict mode honest.
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    await requestAccountDeletionService(ctx.userId);
  },
});

export const listAddresses = createAction({
  schema: listAddressesSchema,
  auth: 'user',
  handler: (_input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return listAddressesService(ctx.userId);
  },
});

export const upsertAddress = createAction({
  schema: upsertAddressSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return upsertAddressService(ctx.userId, input);
  },
});

export const deleteAddress = createAction({
  schema: addressIdSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return deleteAddressService(ctx.userId, input.id);
  },
});

export const setDefaultAddress = createAction({
  schema: addressIdSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return setDefaultAddressService(ctx.userId, input.id);
  },
});

export const updateProfile = createAction({
  schema: updateProfileSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return updateProfileService(ctx.userId, input);
  },
});

// Not rate-limited here beyond requestOtp's own phone/ip limits (04 §9) — the authenticated
// surface (auth: 'user') already requires a valid session, unlike the sign-in OTP request.
export const requestPhoneChange = createAction({
  schema: requestPhoneChangeSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return requestPhoneChangeService(ctx.userId, input.phone, ctx.ip);
  },
});

export const confirmPhoneChange = createAction({
  schema: confirmPhoneChangeSchema,
  auth: 'user',
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return confirmPhoneChangeService(ctx.userId, input.phone, input.code);
  },
});

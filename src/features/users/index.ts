export { isValidE164, normaliseEmail, normalisePhone } from './normalise';
export {
  setCountryPreference,
  requestAccountDeletion,
  listAddresses,
  upsertAddress,
  deleteAddress,
  setDefaultAddress,
} from './actions';
export {
  requestAccountDeletionService,
  cancelAccountDeletion,
  scrubDeletedUsers,
  listAddressesService,
  upsertAddressService,
  deleteAddressService,
  setDefaultAddressService,
  DELETION_GRACE_DAYS,
} from './service';
export { toUserDTO, type UserDTO, toAddressDTO } from './dto';
export type { AddressDTO } from '@/features/checkout';
export { upsertAddressSchema, addressIdSchema, listAddressesSchema } from './schemas';

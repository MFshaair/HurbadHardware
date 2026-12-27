export { isValidE164, normaliseEmail, normalisePhone } from './normalise';
export {
  setCountryPreference,
  requestAccountDeletion,
  listAddresses,
  upsertAddress,
  deleteAddress,
  setDefaultAddress,
  updateProfile,
  requestPhoneChange,
  confirmPhoneChange,
} from './actions';
export {
  requestAccountDeletionService,
  cancelAccountDeletion,
  scrubDeletedUsers,
  listAddressesService,
  upsertAddressService,
  deleteAddressService,
  setDefaultAddressService,
  updateProfileService,
  requestPhoneChangeService,
  confirmPhoneChangeService,
  DELETION_GRACE_DAYS,
} from './service';
export { toUserDTO, type UserDTO, toAddressDTO } from './dto';
export type { AddressDTO } from '@/features/checkout';
export {
  upsertAddressSchema,
  addressIdSchema,
  listAddressesSchema,
  updateProfileSchema,
  requestPhoneChangeSchema,
  confirmPhoneChangeSchema,
} from './schemas';

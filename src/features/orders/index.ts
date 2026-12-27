export {
  createOrder,
  type CreateOrderInput,
  type CreateOrderResult,
  type OrderAddressSnapshot,
  type OrderFulfilment,
} from './service';
export { ORDER_NUMBER_RE, generateOrderNumber, withUniqueOrderNumber } from './order-number';
export {
  ORDER_TRANSITIONS,
  PRE_SHIPPED_STATUSES,
  canTransition,
  isAllowedTransition,
  isCancellableByCustomer,
  type Actor,
  type TransitionCheck,
  type TransitionableOrder,
} from './state-machine';

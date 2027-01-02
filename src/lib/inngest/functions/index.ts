import type { InngestFunction } from 'inngest';
import { notifyDispatch } from './notify-dispatch';
import { ordersPostPayment } from './orders-post-payment';
import { ordersDelivered } from './orders-delivered';
import { paymentsReconcile } from './payments-reconcile';
import { inventoryExpireReservations } from './inventory-expire-reservations';
import { currencyRefreshRates } from './currency-refresh-rates';
import { loyaltyExpire } from './loyalty-expire';
import { cartAbandonment } from './cart-abandonment';
import { stockBackInStock } from './stock-back-in-stock';
import { usersScrubDeleted } from './users-scrub-deleted';
import { catalogFbtRefresh } from './catalog-fbt-refresh';

export const functions: InngestFunction.Any[] = [
  notifyDispatch,
  ordersPostPayment,
  ordersDelivered,
  paymentsReconcile,
  inventoryExpireReservations,
  currencyRefreshRates,
  loyaltyExpire,
  cartAbandonment,
  stockBackInStock,
  usersScrubDeleted,
  catalogFbtRefresh,
];

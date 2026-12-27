import type { InngestFunction } from 'inngest';
import { notifyDispatch } from './notify-dispatch';
import { ordersPostPayment } from './orders-post-payment';
import { ordersDelivered } from './orders-delivered';

export const functions: InngestFunction.Any[] = [notifyDispatch, ordersPostPayment, ordersDelivered];

import type { InngestFunction } from 'inngest';
import { notifyDispatch } from './notify-dispatch';

export const functions: InngestFunction.Any[] = [notifyDispatch];

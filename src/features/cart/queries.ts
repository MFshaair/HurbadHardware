import type { Money } from '@/lib/money';
import { resolveRequestContext } from '@/lib/action-context';
import { buildCartDTO, loadCartAggregate } from './dto';
import type { CartDTO } from './dto';
import type { CartIdentity } from './service';

export async function getCart(): Promise<CartDTO> {
  const ctx = await resolveRequestContext();
  const identity: CartIdentity = { userId: ctx.userId, cartToken: ctx.cartToken };
  const aggregate = await loadCartAggregate(identity);
  return buildCartDTO(aggregate, { locale: ctx.locale, currency: ctx.currency, country: ctx.country });
}

export async function getCartSummary(): Promise<{ itemCount: number; total: Money }> {
  const dto = await getCart();
  return { itemCount: dto.itemCount, total: dto.totals.total };
}

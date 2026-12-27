import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';

const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound }));

describe('__fake guard', () => {
  beforeEach(() => {
    notFound.mockClear();
  });
  afterEach(() => {
    process.env.PROVIDER_MODE = 'fake';
  });

  it('throws notFound when PROVIDER_MODE is not fake', async () => {
    process.env.PROVIDER_MODE = 'live';
    const { assertFakeMode } = await import('@/app/%5F%5Ffake/guard');
    expect(() => {
      assertFakeMode();
    }).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledOnce();
  });

  it('does nothing in fake mode', async () => {
    process.env.PROVIDER_MODE = 'fake';
    const { assertFakeMode } = await import('@/app/%5F%5Ffake/guard');
    expect(() => {
      assertFakeMode();
    }).not.toThrow();
  });
});

describe('POST /__fake/order-admin', () => {
  beforeEach(async () => {
    await truncateAll();
    process.env.PROVIDER_MODE = 'fake';
  });

  it('transitions an order as staff', async () => {
    await createUser({ email: 'staff@hurbad.local', role: 'STAFF' });
    const order = await createOrder({ status: 'CONFIRMED', cartToken: 'g' });
    const { POST } = await import('@/app/%5F%5Ffake/order-admin/route');
    const res = await POST(
      new Request('http://localhost/__fake/order-admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderNumber: order.orderNumber, to: 'PROCESSING' }),
      }),
    );
    expect(res.status).toBe(200);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PROCESSING');
  });

  it('returns 404 when PROVIDER_MODE is live', async () => {
    process.env.PROVIDER_MODE = 'live';
    const { POST } = await import('@/app/%5F%5Ffake/order-admin/route');
    const res = await POST(
      new Request('http://localhost/__fake/order-admin', { method: 'POST', body: '{}' }),
    );
    expect(res.status).toBe(404);
  });
});

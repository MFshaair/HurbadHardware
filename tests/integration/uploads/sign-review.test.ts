import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';

function post(body: unknown): Request {
  return new Request('https://hurbad.example/api/uploads/sign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const mockSession = vi.hoisted(() => ({
  current: null as null | { user: { id: string; role: string } },
}));
vi.mock('@/lib/auth', () => ({ auth: () => Promise.resolve(mockSession.current) }));

import { POST } from '@/app/api/uploads/sign/route';

describe('POST /api/uploads/sign — review purpose', () => {
  beforeEach(async () => {
    await truncateAll();
    mockSession.current = null;
  });

  it('signs a review image for a signed-in customer', async () => {
    const user = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 1 }] });
    mockSession.current = { user: { id: user.id, role: 'CUSTOMER' } };
    const res = await POST(
      post({ purpose: 'review', contentType: 'image/webp', sizeBytes: 500_000, productId: product.id }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string; key: string; publicUrl: string };
    expect(body.key).toMatch(new RegExp(`^reviews/${product.id}/${user.id}/[a-z0-9]+\\.webp$`));
    expect(body.url).toBeTruthy();
    expect(body.publicUrl).toContain(body.key);
  });

  it('rejects an anonymous caller', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 1 }] });
    const res = await POST(
      post({ purpose: 'review', contentType: 'image/webp', sizeBytes: 1000, productId: product.id }),
    );
    expect(res.status).toBe(401);
  });

  it('rejects a customer asking for a staff purpose', async () => {
    const user = await createUser();
    mockSession.current = { user: { id: user.id, role: 'CUSTOMER' } };
    const res = await POST(post({ purpose: 'product', contentType: 'image/webp', sizeBytes: 1000 }));
    expect(res.status).toBe(403);
  });

  it('rejects a disallowed type and an oversized file', async () => {
    const user = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 1 }] });
    mockSession.current = { user: { id: user.id, role: 'CUSTOMER' } };
    const bad = await POST(
      post({ purpose: 'review', contentType: 'image/gif', sizeBytes: 1000, productId: product.id }),
    );
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe('UPLOAD_TYPE_INVALID');
    const big = await POST(
      post({ purpose: 'review', contentType: 'image/webp', sizeBytes: 9_000_000, productId: product.id }),
    );
    expect(((await big.json()) as { error: { code: string } }).error.code).toBe('UPLOAD_TOO_LARGE');
  });

  it('rejects a review upload with no productId', async () => {
    const user = await createUser();
    mockSession.current = { user: { id: user.id, role: 'CUSTOMER' } };
    const res = await POST(post({ purpose: 'review', contentType: 'image/webp', sizeBytes: 1000 }));
    expect(res.status).toBe(400);
  });

  it('rejects an upload against a soft-deleted product', async () => {
    const user = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 1 }] });
    await db.product.update({ where: { id: product.id }, data: { deletedAt: new Date() } });
    mockSession.current = { user: { id: user.id, role: 'CUSTOMER' } };
    const res = await POST(
      post({ purpose: 'review', contentType: 'image/webp', sizeBytes: 1000, productId: product.id }),
    );
    expect(res.status).toBe(404);
  });
});

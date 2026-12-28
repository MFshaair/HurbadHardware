import { describe, it, expect, vi, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, mockSession } from '../admin-ctx';

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
vi.mock('next/navigation', () => ({ redirect: (u: string) => redirect(u) }));

describe('admin layout gate', () => {
  beforeEach(async () => {
    await truncateAll();
    redirect.mockClear();
  });

  it('redirects anonymous users to sign-in', async () => {
    mockSession(null);
    const { getAdminSession } = await import('@/lib/auth-rbac');
    await expect(getAdminSession()).rejects.toThrow('REDIRECT:/en/sign-in?next=/admin');
  });

  it('redirects OTP-only staff sessions', async () => {
    const { staff } = await seedStaff();
    mockSession({ user: { id: staff.id, role: 'STAFF', amr: ['otp'] } });
    const { getAdminSession } = await import('@/lib/auth-rbac');
    await expect(getAdminSession()).rejects.toThrow('REDIRECT:/en/sign-in?next=/admin');
  });

  it('re-reads role from DB (demoted user is rejected)', async () => {
    const { staff } = await seedStaff();
    mockSession({ user: { id: staff.id, role: 'STAFF', amr: ['email'] } });
    const { db } = await import('@/lib/db');
    await db.user.update({ where: { id: staff.id }, data: { role: 'CUSTOMER' } });
    const { getAdminSession } = await import('@/lib/auth-rbac');
    await expect(getAdminSession()).rejects.toThrow('REDIRECT:/en/sign-in?next=/admin');
  });

  it('requireRole(MANAGER) throws FORBIDDEN for STAFF and passes for ADMIN', async () => {
    const { staff, admin } = await seedStaff();
    const { requireRole } = await import('@/lib/auth-rbac');
    mockSession({ user: { id: staff.id, role: 'STAFF', amr: ['email'] } });
    await expect(requireRole('MANAGER')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    mockSession({ user: { id: admin.id, role: 'ADMIN', amr: ['oauth'] } });
    await expect(requireRole('MANAGER')).resolves.toMatchObject({ user: { id: admin.id } });
  });
});

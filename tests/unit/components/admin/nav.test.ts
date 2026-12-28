import { describe, it, expect } from 'vitest';
import { navForRole, ADMIN_NAV } from '@/components/admin/shell/nav';

describe('admin nav', () => {
  it('hides manager/admin items from STAFF', () => {
    const hrefs = navForRole('STAFF').map((n) => n.href);
    expect(hrefs).toContain('/admin/orders');
    expect(hrefs).not.toContain('/admin/settings');
    expect(hrefs).not.toContain('/admin/coupons');
  });
  it('shows everything to ADMIN', () => {
    expect(navForRole('ADMIN')).toHaveLength(ADMIN_NAV.length);
  });
});

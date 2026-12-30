import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAdminSession } from '@/lib/auth-rbac';
import { getAdminCustomer } from '@/features/users/admin-queries';
import { CustomerActions } from '@/components/admin/customers/CustomerActions';
import { CustomerNotes } from '@/components/admin/customers/CustomerNotes';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export default async function AdminCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  const { id } = await params;
  const c = await getAdminCustomer(id);
  if (!c) notFound();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 font-display text-2xl">
          {c.name ?? 'Customer'} {c.isBlocked && <Badge variant="destructive">Blocked</Badge>}
        </h1>
        <CustomerActions
          userId={c.id}
          name={c.name ?? c.phone ?? c.id}
          isBlocked={c.isBlocked}
          isAdmin={session.user.role === 'ADMIN'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
            <h2 className="mb-2 font-display text-lg">Orders</h2>
            <ul className="divide-y divide-hairline text-sm dark:divide-hairline-dark">
              {c.orders.length === 0 ? (
                <li className="py-2 text-ink-2 dark:text-on-dark-2">No orders yet.</li>
              ) : (
                c.orders.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-2">
                    <Link href={`/admin/orders/${o.id}`} className="font-mono underline">
                      {o.orderNumber}
                    </Link>
                    <Badge variant="outline">{o.status}</Badge>
                    <span className="text-ink-2 dark:text-on-dark-2">
                      {new Date(o.createdAt).toLocaleDateString('en-KE')}
                    </span>
                    <span className="ml-auto font-mono">${(o.totalUsdCents / 100).toFixed(2)}</span>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
            <h2 className="mb-2 font-display text-lg">
              Loyalty{' '}
              <span className="text-sm text-ink-2 dark:text-on-dark-2">
                balance {c.loyalty.balance} points
              </span>
            </h2>
            <ul className="divide-y divide-hairline text-sm dark:divide-hairline-dark">
              {c.loyalty.ledger.map((t) => (
                <li key={t.id} className="flex gap-3 py-1">
                  <span>{t.type}</span>
                  <span className={t.points < 0 ? 'text-danger' : 'text-success'}>
                    {t.points > 0 ? `+${t.points}` : t.points}
                  </span>
                  <span className="text-ink-2 dark:text-on-dark-2">{t.note ?? ''}</span>
                  <span className="ml-auto text-xs text-ink-2 dark:text-on-dark-2">
                    {new Date(t.createdAt).toLocaleDateString('en-KE')}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <CustomerNotes userId={c.id} notes={c.notes} />
        </div>

        <div className="space-y-4">
          <section className="space-y-1 rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark">
            <h2 className="font-display text-lg">Profile</h2>
            <p className="font-mono">{c.phone ?? '—'}</p>
            <p>{c.email ?? '—'}</p>
            <p className="text-ink-2 dark:text-on-dark-2">
              {c.country} · {c.locale} · {c.currency}
            </p>
            <p className="text-xs text-ink-2 dark:text-on-dark-2">
              Joined {new Date(c.createdAt).toLocaleDateString('en-KE')} · last login{' '}
              {c.lastLoginAt ? new Date(c.lastLoginAt).toLocaleString('en-KE') : 'never'}
            </p>
            {c.blockedReason && <p className="text-xs text-danger">Blocked: {c.blockedReason}</p>}
            {c.deletionRequestedAt && (
              <p className="text-xs text-warning">
                Deletion requested {new Date(c.deletionRequestedAt).toLocaleDateString('en-KE')}
              </p>
            )}
            <p className="text-xs text-ink-2 dark:text-on-dark-2">
              Channels: WhatsApp {c.channels.whatsappOptIn ? 'on' : 'off'} · SMS{' '}
              {c.channels.smsOptIn ? 'on' : 'off'} · Email {c.channels.emailOptIn ? 'on' : 'off'} · prefers{' '}
              {c.channels.preferred}
            </p>
          </section>

          <section className="rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark">
            <h2 className="mb-2 font-display text-lg">Addresses</h2>
            {c.addresses.length === 0 ? (
              <p className="text-ink-2 dark:text-on-dark-2">None saved.</p>
            ) : (
              c.addresses.map((a) => (
                <address key={a.id} className="mb-2 not-italic">
                  <span className="block font-medium">
                    {a.label ?? 'Address'}
                    {a.isDefault ? ' (default)' : ''}
                  </span>
                  <span className="block">
                    {a.fullName} · {a.phone}
                  </span>
                  <span className="block text-ink-2 dark:text-on-dark-2">
                    {[a.street, a.district, a.city, a.country].filter(Boolean).join(', ')}
                  </span>
                  {a.landmark && (
                    <span className="block text-ink-2 dark:text-on-dark-2">Landmark: {a.landmark}</span>
                  )}
                </address>
              ))
            )}
          </section>

          <section className="rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark">
            <h2 className="mb-2 font-display text-lg">Notifications</h2>
            <ul className="space-y-1 text-xs text-ink-2 dark:text-on-dark-2">
              {c.notifications.length === 0 ? (
                <li>None sent.</li>
              ) : (
                c.notifications.map((n) => (
                  <li key={n.id}>
                    {n.templateKey} · {n.channel} · {n.status} ·{' '}
                    {new Date(n.createdAt).toLocaleDateString('en-KE')}
                  </li>
                ))
              )}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminSetUserRole, adminUpsertStaffUser } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

const ROLES = ['STAFF', 'MANAGER', 'ADMIN'] as const;

export function StaffPanel({
  staff,
  currentUserId,
}: {
  staff: AdminSettingsDTO['staff'];
  currentUserId: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<(typeof ROLES)[number]>('STAFF');
  const [pending, startTransition] = useTransition();

  const invite = () => {
    startTransition(async () => {
      const res = await adminUpsertStaffUser({ email, role });
      if (res.ok) {
        setEmail('');
        toast.success(`Magic link sent to ${email}`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const changeRole = (userId: string, next: string) => {
    if (!window.confirm(`Change this user's role to ${next}? They will be signed out everywhere.`)) return;
    startTransition(async () => {
      const res = await adminSetUserRole({ userId, role: next as never });
      if (res.ok) {
        toast.success('Role updated');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1">
          <span className="text-sm">Invite by email</span>
          <Input
            className="w-64"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            placeholder="name@hurbad.com"
          />
        </label>
        <div className="space-y-1">
          <span className="text-sm">Role</span>
          <Select
            value={role}
            onValueChange={(v) => {
              setRole(v as typeof role);
            }}
          >
            <SelectTrigger className="w-40" aria-label="Invite role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={invite} disabled={pending || !email.includes('@')}>
          Send invite
        </Button>
      </div>
      <p className="text-xs text-ink-2 dark:text-on-dark-2">
        Staff sign in with a magic link or Google — password sign-in does not exist.
      </p>

      <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
        {staff.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="font-medium">{s.name ?? s.email}</span>
            <span className="text-ink-2 dark:text-on-dark-2">{s.email}</span>
            {s.invitePending && <Badge variant="outline">Invite pending</Badge>}
            <span className="text-xs text-ink-2 dark:text-on-dark-2">
              last login {s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleDateString('en-KE') : 'never'}
            </span>
            <div className="ml-auto">
              {s.id === currentUserId ? (
                <Badge>{s.role} (you)</Badge>
              ) : (
                <Select
                  value={s.role}
                  onValueChange={(v) => {
                    changeRole(s.id, v);
                  }}
                >
                  <SelectTrigger className="w-36" aria-label={`Role for ${s.email}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {['CUSTOMER', ...ROLES].map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

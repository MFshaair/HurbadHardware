'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { adminBlockCustomer, adminExportCustomer, adminScrubCustomer } from '@/features/users/admin-actions';

export function CustomerActions({
  userId,
  name,
  isBlocked,
  isAdmin,
}: {
  userId: string;
  name: string;
  isBlocked: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const toggleBlock = () => {
    const reason = isBlocked ? null : window.prompt(`Reason for blocking ${name}`);
    if (!isBlocked && !reason) return;
    if (!window.confirm(`${isBlocked ? 'Unblock' : 'Block'} ${name}? This signs them out of every device.`))
      return;
    startTransition(async () => {
      const res = await adminBlockCustomer({ userId, isBlocked: !isBlocked, reason });
      if (res.ok) {
        toast.success(res.data.isBlocked ? 'Customer blocked' : 'Customer unblocked');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  // The sandbox blocks script-driven downloads, so the export opens in a new tab for the operator to save.
  const exportJson = () => {
    startTransition(async () => {
      const res = await adminExportCustomer({ userId });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      const win = window.open('', '_blank', 'noopener');
      if (!win) {
        toast.error('Allow pop-ups to view the export');
        return;
      }
      const pre = win.document.createElement('pre');
      pre.textContent = JSON.stringify(res.data.json, null, 2);
      win.document.body.append(pre);
    });
  };

  const scrub = () => {
    if (
      window.prompt(
        `Type SCRUB to permanently anonymise ${name}. Orders are kept, personal data is removed.`,
      ) !== 'SCRUB'
    )
      return;
    startTransition(async () => {
      const res = await adminScrubCustomer({ userId });
      if (res.ok) {
        toast.success('Customer scrubbed');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          exportJson();
        }}
        disabled={pending}
      >
        Export JSON
      </Button>
      {isAdmin && (
        <Button
          size="sm"
          variant="outline"
          className={isBlocked ? undefined : 'text-danger'}
          onClick={toggleBlock}
          disabled={pending}
        >
          {isBlocked ? 'Unblock' : 'Block'}
        </Button>
      )}
      {isAdmin && (
        <Button size="sm" variant="outline" className="text-danger" onClick={scrub} disabled={pending}>
          Request scrub
        </Button>
      )}
    </div>
  );
}

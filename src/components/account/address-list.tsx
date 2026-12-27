'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import type { CountryCode } from '@prisma/client';
import type { AddressDTO } from '@/features/checkout';
import { deleteAddress, setDefaultAddress } from '@/features/users/actions';
import { AddressForm } from './address-form';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/layout/empty-state';

export function AddressList({
  initial,
  zones,
  defaultCountry,
}: {
  initial: AddressDTO[];
  zones: { country: CountryCode; city: string }[];
  defaultCountry: CountryCode;
}) {
  const t = useTranslations('account.addresses');
  const [list, setList] = useState(initial);
  const [editing, setEditing] = useState<AddressDTO | null>(null);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  function save(next: AddressDTO[]): void {
    setList(next);
    setOpen(false);
    setEditing(null);
  }

  function remove(id: string): void {
    startTransition(async () => {
      const res = await deleteAddress({ id });
      if (res.ok) setList(res.data);
    });
  }

  function makeDefault(id: string): void {
    startTransition(async () => {
      const res = await setDefaultAddress({ id });
      if (res.ok) setList(res.data);
    });
  }

  return (
    <div className="space-y-4">
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setEditing(null);
        }}
      >
        <DialogTrigger asChild>
          <Button>{t('add')}</Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t('editTitle') : t('addTitle')}</DialogTitle>
          </DialogHeader>
          <AddressForm
            address={editing ?? undefined}
            zones={zones}
            defaultCountry={defaultCountry}
            onSaved={save}
          />
        </DialogContent>
      </Dialog>

      {list.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((a) => (
            <li
              key={a.id}
              className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{a.label ?? a.fullName}</p>
                {a.isDefault ? <Badge>{t('default')}</Badge> : null}
              </div>
              <address className="mt-1 text-sm text-ink-2 not-italic dark:text-on-dark-2">
                {a.fullName}
                <br />
                {a.phone}
                <br />
                {[a.street, a.district, a.city].filter(Boolean).join(', ')}
                <br />
                {a.landmark}
              </address>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(a);
                    setOpen(true);
                  }}
                >
                  {t('edit')}
                </Button>
                {!a.isDefault ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      makeDefault(a.id);
                    }}
                  >
                    {t('makeDefault')}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  onClick={() => {
                    remove(a.id);
                  }}
                >
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

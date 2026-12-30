'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { adminUpdateStoreSettings } from '@/features/admin/settings-actions';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

export function StoreSettings({ initial }: { initial: AdminSettingsDTO['store'] }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof AdminSettingsDTO['store']>(k: K, v: AdminSettingsDTO['store'][K]) => {
    setS((p) => ({ ...p, [k]: v }));
  };

  const save = () => {
    startTransition(async () => {
      const res = await adminUpdateStoreSettings(s);
      if (!res.ok) {
        setErrors(res.error.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      toast.success('Store settings saved');
      router.refresh();
    });
  };

  return (
    <div className="max-w-2xl space-y-3">
      <label className="block space-y-1">
        <span className="text-sm">Store name</span>
        <Input
          value={s.name}
          onChange={(e) => {
            set('name', e.target.value);
          }}
        />
        {errors.name && <p className="text-xs text-danger">{errors.name.join(', ')}</p>}
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Support WhatsApp (E.164)</span>
        <Input
          value={s.supportWhatsapp}
          placeholder="+252611234567"
          onChange={(e) => {
            set('supportWhatsapp', e.target.value);
          }}
        />
        {errors.supportWhatsapp && <p className="text-xs text-danger">{errors.supportWhatsapp.join(', ')}</p>}
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Support email</span>
        <Input
          type="email"
          value={s.supportEmail}
          onChange={(e) => {
            set('supportEmail', e.target.value);
          }}
        />
        {errors.supportEmail && <p className="text-xs text-danger">{errors.supportEmail.join(', ')}</p>}
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Announcement (EN)</span>
        <Textarea
          value={s.announcementEn ?? ''}
          onChange={(e) => {
            set('announcementEn', e.target.value || null);
          }}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm">Announcement (SO)</span>
        <Textarea
          value={s.announcementSo ?? ''}
          onChange={(e) => {
            set('announcementSo', e.target.value || null);
          }}
        />
      </label>
      <Button onClick={save} disabled={pending}>
        {pending ? 'Saving…' : 'Save store settings'}
      </Button>
    </div>
  );
}

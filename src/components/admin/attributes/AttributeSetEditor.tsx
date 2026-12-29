'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminUpsertAttributeSet } from '@/features/catalog/admin-actions';
import type { AdminAttributeDTO, AdminAttributeSetDTO } from '@/features/catalog/admin-queries';

interface Item {
  attributeId: string;
  groupName: string;
  position: number;
  isRequired: boolean;
}

export function AttributeSetEditor({
  set,
  attributes,
  onClose,
}: {
  set: AdminAttributeSetDTO | null;
  attributes: AdminAttributeDTO[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(set?.name ?? '');
  const [items, setItems] = useState<Item[]>(
    set?.items.map((i) => ({
      attributeId: i.attributeId,
      groupName: i.groupName,
      position: i.position,
      isRequired: i.isRequired,
    })) ?? [],
  );
  const [pending, startTransition] = useTransition();

  const submit = () => {
    startTransition(async () => {
      const res = await adminUpsertAttributeSet({
        ...(set ? { id: set.id } : {}),
        name,
        items: items.map((i, idx) => ({ ...i, position: idx })),
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success('Attribute set saved');
      onClose();
      router.refresh();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{set ? `Edit ${set.name}` : 'New attribute set'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-sm">Set name</span>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </label>
          {items.map((item, i) => (
            <div key={i} className="grid items-center gap-2 md:grid-cols-[1fr_1fr_auto_auto]">
              <Select
                value={item.attributeId}
                onValueChange={(v) => {
                  setItems((p) => p.map((x, j) => (j === i ? { ...x, attributeId: v } : x)));
                }}
              >
                <SelectTrigger aria-label={`Attribute ${i + 1}`}>
                  <SelectValue placeholder="Attribute" />
                </SelectTrigger>
                <SelectContent>
                  {attributes.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.label.en || a.key}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                aria-label={`Group for attribute ${i + 1}`}
                placeholder="Group (Display, Performance…)"
                value={item.groupName}
                onChange={(e) => {
                  setItems((p) => p.map((x, j) => (j === i ? { ...x, groupName: e.target.value } : x)));
                }}
              />
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={item.isRequired}
                  aria-label={`Required for attribute ${i + 1}`}
                  onCheckedChange={(c) => {
                    setItems((p) => p.map((x, j) => (j === i ? { ...x, isRequired: c } : x)));
                  }}
                />
                Required
              </label>
              <Button
                type="button"
                variant="ghost"
                className="text-danger"
                onClick={() => {
                  setItems((p) => p.filter((_, j) => j !== i));
                }}
              >
                <Trash2 size={14} aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setItems((p) => [
                ...p,
                {
                  attributeId: attributes[0]?.id ?? '',
                  groupName: 'General',
                  position: p.length,
                  isRequired: false,
                },
              ]);
            }}
          >
            <Plus size={14} aria-hidden /> Add attribute
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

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
import { adminUpsertAttribute } from '@/features/catalog/admin-actions';
import type { AdminAttributeDTO } from '@/features/catalog/admin-queries';

interface OptionDraft {
  id?: string;
  value: string;
  position: number;
  label: { en: string; so: string };
}
type Draft = Omit<AdminAttributeDTO, 'id' | 'options'> & { id?: string; options: OptionDraft[] };
const EMPTY: Draft = {
  key: '',
  type: 'SELECT',
  unit: null,
  isFilterable: true,
  isComparable: true,
  position: 0,
  label: { en: '', so: '' },
  options: [],
};

function fieldErrorsOf(error: {
  fieldErrors?: Record<string, string[]>;
  meta?: unknown;
}): Record<string, string[]> {
  return (
    error.fieldErrors ??
    (error.meta as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors ??
    {}
  );
}

export function AttributeEditor({
  attribute,
  onClose,
}: {
  attribute: AdminAttributeDTO | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [a, setA] = useState<Draft>(attribute ?? EMPTY);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const hasOptions = a.type === 'SELECT' || a.type === 'MULTI';

  const submit = () => {
    startTransition(async () => {
      const res = await adminUpsertAttribute({
        ...(a.id ? { id: a.id } : {}),
        key: a.key,
        type: a.type,
        unit: a.unit,
        isFilterable: a.isFilterable,
        isComparable: a.isComparable,
        position: a.position,
        label: a.label,
        options: hasOptions
          ? a.options.map((o, i) => ({
              ...(o.id ? { id: o.id } : {}),
              value: o.value,
              position: i,
              label: o.label,
            }))
          : [],
      });
      if (!res.ok) {
        setErrors(fieldErrorsOf(res.error));
        toast.error(res.error.message);
        return;
      }
      toast.success('Attribute saved');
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
          <DialogTitle>{a.id ? `Edit ${a.key}` : 'New attribute'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm">Key</span>
              <Input
                value={a.key}
                onChange={(e) => {
                  setA((p) => ({ ...p, key: e.target.value }));
                }}
              />
              {errors.key && <span className="text-xs text-danger">{errors.key.join(', ')}</span>}
            </label>
            <div className="space-y-1">
              <span className="text-sm">Type</span>
              <Select
                value={a.type}
                onValueChange={(v) => {
                  setA((p) => ({ ...p, type: v as Draft['type'] }));
                }}
              >
                <SelectTrigger aria-label="Attribute type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['TEXT', 'SELECT', 'MULTI', 'NUMBER', 'BOOLEAN'] as const).map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="space-y-1">
              <span className="text-sm">Unit</span>
              <Input
                value={a.unit ?? ''}
                placeholder="GB, inch, MP"
                onChange={(e) => {
                  setA((p) => ({ ...p, unit: e.target.value || null }));
                }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Position</span>
              <Input
                type="number"
                min={0}
                value={a.position}
                onChange={(e) => {
                  setA((p) => ({ ...p, position: Number(e.target.value) }));
                }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Label (EN)</span>
              <Input
                value={a.label.en}
                onChange={(e) => {
                  setA((p) => ({ ...p, label: { ...p.label, en: e.target.value } }));
                }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Label (SO)</span>
              <Input
                value={a.label.so}
                onChange={(e) => {
                  setA((p) => ({ ...p, label: { ...p.label, so: e.target.value } }));
                }}
              />
            </label>
          </div>
          <div className="flex gap-6">
            <label className="flex items-center gap-2">
              <Switch
                checked={a.isFilterable}
                onCheckedChange={(c) => {
                  setA((p) => ({ ...p, isFilterable: c }));
                }}
                aria-label="Filterable"
              />
              <span className="text-sm">Filterable</span>
            </label>
            <label className="flex items-center gap-2">
              <Switch
                checked={a.isComparable}
                onCheckedChange={(c) => {
                  setA((p) => ({ ...p, isComparable: c }));
                }}
                aria-label="Comparable"
              />
              <span className="text-sm">Comparable</span>
            </label>
          </div>

          {hasOptions && (
            <section className="space-y-2">
              <h4 className="text-sm font-medium">Options</h4>
              {errors.options && <p className="text-xs text-danger">{errors.options.join(', ')}</p>}
              {a.options.map((o, i) => (
                <div key={o.id ?? i} className="grid gap-2 md:grid-cols-4">
                  <Input
                    aria-label={`Option ${i + 1} value`}
                    placeholder="8gb"
                    value={o.value}
                    onChange={(e) => {
                      setA((p) => ({
                        ...p,
                        options: p.options.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)),
                      }));
                    }}
                  />
                  <Input
                    aria-label={`Option ${i + 1} English label`}
                    placeholder="8 GB"
                    value={o.label.en}
                    onChange={(e) => {
                      setA((p) => ({
                        ...p,
                        options: p.options.map((x, j) =>
                          j === i ? { ...x, label: { ...x.label, en: e.target.value } } : x,
                        ),
                      }));
                    }}
                  />
                  <Input
                    aria-label={`Option ${i + 1} Somali label`}
                    placeholder="8 GB"
                    value={o.label.so}
                    onChange={(e) => {
                      setA((p) => ({
                        ...p,
                        options: p.options.map((x, j) =>
                          j === i ? { ...x, label: { ...x.label, so: e.target.value } } : x,
                        ),
                      }));
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-danger"
                    onClick={() => {
                      setA((p) => ({ ...p, options: p.options.filter((_, j) => j !== i) }));
                    }}
                  >
                    <Trash2 size={14} aria-hidden /> Remove
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setA((p) => ({
                    ...p,
                    options: [
                      ...p.options,
                      { value: '', position: p.options.length, label: { en: '', so: '' } },
                    ],
                  }));
                }}
              >
                <Plus size={14} aria-hidden /> Add option
              </Button>
            </section>
          )}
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

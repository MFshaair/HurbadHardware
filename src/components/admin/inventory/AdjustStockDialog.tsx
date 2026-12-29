'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminAdjustStock } from '@/features/inventory/admin-actions';
import type { InventoryRowDTO } from '@/features/inventory/admin-queries';

export function AdjustStockDialog({ row, onClose }: { row: InventoryRowDTO; onClose: () => void }) {
  const router = useRouter();
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState<'RECEIVE' | 'ADJUSTMENT' | 'DAMAGE'>('RECEIVE');
  const [reference, setReference] = useState('');
  const [pending, startTransition] = useTransition();

  const submit = () => {
    startTransition(async () => {
      const res = await adminAdjustStock({
        variantId: row.variantId,
        warehouseId: row.warehouseId,
        delta,
        reason,
        reference: reference || undefined,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(
        `${row.sku} at ${row.warehouseCode}: on hand ${res.data.before.onHand} → ${res.data.after.onHand}${res.data.restocked ? ' · back-in-stock alerts queued' : ''}`,
      );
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Adjust stock — {row.sku} @ {row.warehouseCode}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">
          On hand {row.onHand} · reserved {row.reserved} · available {row.available}
        </p>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-sm">Delta (negative removes stock)</span>
            <Input
              type="number"
              value={delta}
              onChange={(e) => {
                setDelta(Number(e.target.value));
              }}
            />
          </label>
          <div className="space-y-1">
            <span className="text-sm">Reason</span>
            <Select
              value={reason}
              onValueChange={(v) => {
                setReason(v as typeof reason);
              }}
            >
              <SelectTrigger aria-label="Reason">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RECEIVE">Receive</SelectItem>
                <SelectItem value="ADJUSTMENT">Adjustment</SelectItem>
                <SelectItem value="DAMAGE">Damage</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="block space-y-1">
            <span className="text-sm">Reference (PO number, note)</span>
            <Input
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
              }}
            />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              submit();
            }}
            disabled={pending || delta === 0}
          >
            {pending ? 'Saving…' : 'Apply adjustment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

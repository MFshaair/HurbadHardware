'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminTransferStock } from '@/features/inventory/admin-actions';
import type { InventoryRowDTO } from '@/features/inventory/admin-queries';

export function TransferStockDialog({
  row,
  warehouses,
  onClose,
}: {
  row: InventoryRowDTO;
  warehouses: { id: string; code: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [toWarehouseId, setTo] = useState(warehouses.find((w) => w.id !== row.warehouseId)?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [reference, setReference] = useState('');
  const [pending, startTransition] = useTransition();

  const submit = () => {
    startTransition(async () => {
      const res = await adminTransferStock({
        variantId: row.variantId,
        fromWarehouseId: row.warehouseId,
        toWarehouseId,
        quantity,
        reference: reference || undefined,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(`Transferred ${quantity} × ${row.sku} (${res.data.reference})`);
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
          <DialogTitle>Transfer stock — {row.sku}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">
          From {row.warehouseCode} (available {row.available})
        </p>
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="text-sm">To warehouse</span>
            <Select value={toWarehouseId} onValueChange={setTo}>
              <SelectTrigger aria-label="Destination warehouse">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {warehouses
                  .filter((w) => w.id !== row.warehouseId)
                  .map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <label className="block space-y-1">
            <span className="text-sm">Quantity</span>
            <Input
              type="number"
              min={1}
              max={row.available}
              value={quantity}
              onChange={(e) => {
                setQuantity(Number(e.target.value));
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Reference</span>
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
            disabled={pending || !toWarehouseId || quantity < 1}
          >
            {pending ? 'Transferring…' : 'Transfer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

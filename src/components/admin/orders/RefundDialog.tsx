'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { adminRequestRefund } from '@/features/orders/admin-actions';

export function RefundDialog({
  orderId,
  orderNumber,
  paymentId,
  maxUsdCents,
  onClose,
}: {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  maxUsdCents: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState((maxUsdCents / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    const amountUsdCents = Math.round(Number(amount) * 100);
    if (
      !window.confirm(
        `Refund $${(amountUsdCents / 100).toFixed(2)} on order ${orderNumber}? This cannot be undone.`,
      )
    )
      return;
    startTransition(async () => {
      const res = await adminRequestRefund({ orderId, paymentId, amountUsdCents, reason, restock });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(
        res.data.status === 'MANUAL'
          ? 'This provider does not support API refunds — record the manual reference once you have paid the customer.'
          : `Refund ${res.data.status.toLowerCase()}`,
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
          <DialogTitle>Refund order {orderNumber}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-sm">Amount (USD, max ${(maxUsdCents / 100).toFixed(2)})</span>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              max={(maxUsdCents / 100).toFixed(2)}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Reason</span>
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
              placeholder="Damaged on arrival"
            />
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={restock} onCheckedChange={setRestock} aria-label="Restock items" />
            <span className="text-sm">Restock unshipped items</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="outline"
            className="text-danger"
            onClick={submit}
            disabled={pending || reason.trim().length < 3}
          >
            {pending ? 'Refunding…' : 'Refund'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminAddShipment, adminAddShipmentEvent } from '@/features/orders/admin-actions';
import { SHIPMENT_EVENT_STATUSES } from '@/features/orders/schemas';
import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

export function ShipmentsCard({ order }: { order: AdminOrderDetailDTO }) {
  const router = useRouter();
  const [carrierName, setCarrier] = useState('');
  const [trackingNumber, setTracking] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [eventStatus, setEventStatus] = useState<Record<string, string>>({});
  const [eventLocation, setEventLocation] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const addShipment = () => {
    startTransition(async () => {
      const res = await adminAddShipment({
        orderId: order.id,
        carrierName,
        trackingNumber: trackingNumber || null,
        trackingUrl: trackingUrl || null,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success('Shipment added');
      setCarrier('');
      setTracking('');
      setTrackingUrl('');
      router.refresh();
    });
  };

  const addEvent = (shipmentId: string) => {
    startTransition(async () => {
      const res = await adminAddShipmentEvent({
        shipmentId,
        status: (eventStatus[shipmentId] ?? 'IN_TRANSIT') as (typeof SHIPMENT_EVENT_STATUSES)[number],
        location: eventLocation[shipmentId] === '' ? undefined : eventLocation[shipmentId],
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(
        res.data.orderTransitionedTo
          ? `Event added — order moved to ${res.data.orderTransitionedTo}`
          : 'Event added',
      );
      router.refresh();
    });
  };

  return (
    <section className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Shipments</h2>
      {order.shipments.map((s) => (
        <div key={s.id} className="space-y-2 rounded-md border border-hairline p-3 dark:border-hairline-dark">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{s.carrierName}</span>
            {s.trackingNumber && <span className="font-mono text-xs">{s.trackingNumber}</span>}
            {s.trackingUrl && (
              <a className="text-xs underline" href={s.trackingUrl} target="_blank" rel="noreferrer noopener">
                Track
              </a>
            )}
            {s.deliveredAt && (
              <span className="text-xs text-success">
                Delivered {new Date(s.deliveredAt).toLocaleString('en-KE')}
              </span>
            )}
          </div>
          <ol className="space-y-1 border-l border-hairline pl-3 text-xs text-ink-2 dark:border-hairline-dark dark:text-on-dark-2">
            {s.events.map((e) => (
              <li key={e.id}>
                <span className="font-medium text-ink dark:text-on-dark">{e.status}</span> ·{' '}
                {new Date(e.occurredAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
                {e.location && <> · {e.location}</>}
                {e.description && <> · {e.description}</>} · {e.actor}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={eventStatus[s.id] ?? 'IN_TRANSIT'}
              onValueChange={(v) => {
                setEventStatus((p) => ({ ...p, [s.id]: v }));
              }}
            >
              <SelectTrigger className="w-52" aria-label={`Event status for shipment ${s.carrierName}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHIPMENT_EVENT_STATUSES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st.replaceAll('_', ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="w-44"
              placeholder="Location"
              aria-label={`Event location for shipment ${s.carrierName}`}
              value={eventLocation[s.id] ?? ''}
              onChange={(e) => {
                setEventLocation((p) => ({ ...p, [s.id]: e.target.value }));
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                addEvent(s.id);
              }}
            >
              Add event
            </Button>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-end gap-2 border-t border-hairline pt-3 dark:border-hairline-dark">
        <label className="space-y-1">
          <span className="text-xs">Carrier</span>
          <Input
            className="w-44"
            value={carrierName}
            onChange={(e) => {
              setCarrier(e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs">Tracking number</span>
          <Input
            className="w-44"
            value={trackingNumber}
            onChange={(e) => {
              setTracking(e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs">Tracking URL</span>
          <Input
            className="w-56"
            type="url"
            value={trackingUrl}
            onChange={(e) => {
              setTrackingUrl(e.target.value);
            }}
          />
        </label>
        <Button
          disabled={pending || !carrierName.trim()}
          onClick={() => {
            addShipment();
          }}
        >
          Add shipment
        </Button>
      </div>
    </section>
  );
}

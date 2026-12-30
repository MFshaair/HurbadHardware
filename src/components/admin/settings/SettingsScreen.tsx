'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StoreSettings } from './StoreSettings';
import { CurrenciesPanel } from './CurrenciesPanel';
import { ZonesPanel } from './ZonesPanel';
import { WarehousesPanel } from './WarehousesPanel';
import { PaymentMethodsPanel } from './PaymentMethodsPanel';
import { StaffPanel } from './StaffPanel';
import { NotificationsPanel } from './NotificationsPanel';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

export function SettingsScreen({
  settings,
  currentUserId,
}: {
  settings: AdminSettingsDTO;
  currentUserId: string;
}) {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Settings</h1>
      <Tabs defaultValue="store">
        <TabsList>
          <TabsTrigger value="store">Store</TabsTrigger>
          <TabsTrigger value="currencies">Currencies</TabsTrigger>
          <TabsTrigger value="zones">Delivery zones</TabsTrigger>
          <TabsTrigger value="warehouses">Warehouses</TabsTrigger>
          <TabsTrigger value="payments">Payment methods</TabsTrigger>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>
        <TabsContent value="store" className="pt-4">
          <StoreSettings initial={settings.store} />
        </TabsContent>
        <TabsContent value="currencies" className="pt-4">
          <CurrenciesPanel rates={settings.rates} />
        </TabsContent>
        <TabsContent value="zones" className="pt-4">
          <ZonesPanel zones={settings.zones} />
        </TabsContent>
        <TabsContent value="warehouses" className="pt-4">
          <WarehousesPanel warehouses={settings.warehouses} />
        </TabsContent>
        <TabsContent value="payments" className="pt-4">
          <PaymentMethodsPanel methods={settings.paymentMethods} />
        </TabsContent>
        <TabsContent value="staff" className="pt-4">
          <StaffPanel staff={settings.staff} currentUserId={currentUserId} />
        </TabsContent>
        <TabsContent value="notifications" className="pt-4">
          <NotificationsPanel templates={settings.templates} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

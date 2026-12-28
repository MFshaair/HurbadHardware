import type { Role } from '@prisma/client';
import {
  LayoutDashboard,
  Package,
  FolderTree,
  Tags,
  SlidersHorizontal,
  Boxes,
  ShoppingCart,
  Users,
  Ticket,
  Percent,
  Star,
  MessageCircleQuestion,
  FileText,
  Settings,
  ScrollText,
  BarChart3,
  type LucideIcon,
} from 'lucide-react';
import { ROLE_RANK } from '@/lib/auth-rbac';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  minRole: Role;
  shortcut?: string;
}

export const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, minRole: 'STAFF' },
  { href: '/admin/orders', label: 'Orders', icon: ShoppingCart, minRole: 'STAFF', shortcut: 'g o' },
  { href: '/admin/products', label: 'Products', icon: Package, minRole: 'STAFF', shortcut: 'g p' },
  { href: '/admin/categories', label: 'Categories', icon: FolderTree, minRole: 'STAFF' },
  { href: '/admin/brands', label: 'Brands', icon: Tags, minRole: 'STAFF' },
  { href: '/admin/attributes', label: 'Attributes', icon: SlidersHorizontal, minRole: 'STAFF' },
  { href: '/admin/inventory', label: 'Inventory', icon: Boxes, minRole: 'STAFF', shortcut: 'g i' },
  { href: '/admin/customers', label: 'Customers', icon: Users, minRole: 'STAFF', shortcut: 'g c' },
  { href: '/admin/reviews', label: 'Reviews', icon: Star, minRole: 'STAFF' },
  { href: '/admin/questions', label: 'Questions', icon: MessageCircleQuestion, minRole: 'STAFF' },
  { href: '/admin/coupons', label: 'Coupons', icon: Ticket, minRole: 'MANAGER' },
  { href: '/admin/promotions', label: 'Promotions', icon: Percent, minRole: 'MANAGER' },
  { href: '/admin/content', label: 'Content', icon: FileText, minRole: 'MANAGER' },
  { href: '/admin/reports', label: 'Reports', icon: BarChart3, minRole: 'MANAGER' },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText, minRole: 'MANAGER' },
  { href: '/admin/settings', label: 'Settings', icon: Settings, minRole: 'ADMIN' },
];

export function navForRole(role: Role): NavItem[] {
  return ADMIN_NAV.filter((n) => ROLE_RANK[role] >= ROLE_RANK[n.minRole]);
}

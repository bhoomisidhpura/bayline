import {
  LayoutDashboard,
  PackageOpen,
  ArrowDownToLine,
  Boxes,
  ClipboardList,
  ListChecks,
  Package,
  Truck,
  ClipboardCheck,
  Warehouse,
  Tag,
  Building2,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type NavItem = { label: string; path: string; icon: LucideIcon; permission?: string };
export type NavGroup = { label: string; items: NavItem[] };

export const navGroups: NavGroup[] = [
  {
    label: 'Operate',
    items: [
      { label: 'Dashboard', path: '/', icon: LayoutDashboard },
      { label: 'Receiving', path: '/receiving', icon: PackageOpen, permission: 'receiving:read' },
      { label: 'Putaway', path: '/putaway', icon: ArrowDownToLine, permission: 'inventory:read' },
      { label: 'Inventory', path: '/inventory', icon: Boxes, permission: 'inventory:read' },
      { label: 'Orders', path: '/orders', icon: ClipboardList, permission: 'orders:read' },
      { label: 'Picking', path: '/picking', icon: ListChecks, permission: 'inventory:read' },
      { label: 'Packing', path: '/packing', icon: Package, permission: 'inventory:read' },
      { label: 'Shipping', path: '/shipping', icon: Truck, permission: 'inventory:read' },
      { label: 'Cycle Counts', path: '/cycle-counts', icon: ClipboardCheck, permission: 'inventory:read' },
    ],
  },
  {
    label: 'Configure',
    items: [
      { label: 'Warehouse', path: '/config/warehouse', icon: Warehouse, permission: 'locations:read' },
      { label: 'Items', path: '/config/items', icon: Tag, permission: 'items:read' },
      { label: 'Partners', path: '/config/partners', icon: Building2, permission: 'partners:read' },
      { label: 'Users & Roles', path: '/config/users', icon: ShieldCheck, permission: 'users:read' },
      { label: 'Reason Codes', path: '/config/reasons', icon: FileText, permission: 'inventory:read' },
    ],
  },
];

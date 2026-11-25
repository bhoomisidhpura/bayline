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
  
  export type NavItem = { label: string; path: string; icon: LucideIcon };
  export type NavGroup = { label: string; items: NavItem[] };
  
  export const navGroups: NavGroup[] = [
    {
      label: 'Operate',
      items: [
        { label: 'Dashboard', path: '/', icon: LayoutDashboard },
        { label: 'Receiving', path: '/receiving', icon: PackageOpen },
        { label: 'Putaway', path: '/putaway', icon: ArrowDownToLine },
        { label: 'Inventory', path: '/inventory', icon: Boxes },
        { label: 'Orders', path: '/orders', icon: ClipboardList },
        { label: 'Picking', path: '/picking', icon: ListChecks },
        { label: 'Packing', path: '/packing', icon: Package },
        { label: 'Shipping', path: '/shipping', icon: Truck },
        { label: 'Cycle Counts', path: '/cycle-counts', icon: ClipboardCheck },
      ],
    },
    {
      label: 'Configure',
      items: [
        { label: 'Warehouse', path: '/config/warehouse', icon: Warehouse },
        { label: 'Items', path: '/config/items', icon: Tag },
        { label: 'Partners', path: '/config/partners', icon: Building2 },
        { label: 'Users & Roles', path: '/config/users', icon: ShieldCheck },
        { label: 'Reason Codes', path: '/config/reasons', icon: FileText },
      ],
    },
  ];
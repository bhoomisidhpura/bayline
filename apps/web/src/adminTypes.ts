export type FieldErrors = Record<string, string[]>;

export type PartnerKind = 'suppliers' | 'customers' | 'carriers';

export const partnerKinds: {
  kind: PartnerKind;
  label: string;
  singular: string;
  usedBy: string;
  inactiveNote: string;
}[] = [
  {
    kind: 'suppliers',
    label: 'Suppliers',
    singular: 'supplier',
    usedBy: 'Purchase orders',
    inactiveNote: 'Inactive suppliers are not offered on new purchase orders.',
  },
  {
    kind: 'customers',
    label: 'Customers',
    singular: 'customer',
    usedBy: 'Orders',
    inactiveNote: 'Inactive customers cannot be chosen on new orders.',
  },
  {
    kind: 'carriers',
    label: 'Carriers',
    singular: 'carrier',
    usedBy: 'Shipments',
    inactiveNote: 'Inactive carriers cannot be chosen for new shipments.',
  },
];

export type PartnerRow = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  uses: number;
};

export type ReasonRow = {
  id: string;
  code: string;
  description: string;
  isActive: boolean;
  system: boolean;
  uses: number;
};

export type UserRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  createdAt: string;
  roles: string[];
  isAdmin: boolean;
};

export type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  userCount: number;
  builtIn: boolean;
};

export type PermissionInfo = { key: string; label: string; group: string };

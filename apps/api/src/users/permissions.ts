export type PermissionInfo = { key: string; label: string; group: string };

export const BUILT_IN_ROLES = ['Admin', 'Supervisor', 'Operator', 'Viewer'];

// The one list of what a permission means, shown on the Roles tab.
export const PERMISSION_CATALOG: PermissionInfo[] = [
  { key: 'inventory:read', group: 'Warehouse work', label: 'See stock, history and the workflow screens' },
  { key: 'inventory:write', group: 'Warehouse work', label: 'Adjust, move and re-status stock; start and approve counts' },
  { key: 'inventory:audit', group: 'Warehouse work', label: 'Run the ledger and consistency checks' },
  { key: 'tasks:execute', group: 'Warehouse work', label: 'Do putaway, picking, packing, loading and counting' },
  { key: 'tasks:manage', group: 'Warehouse work', label: 'Generate tasks; open, ship and cancel shipments' },
  { key: 'receiving:read', group: 'Orders and receiving', label: 'See purchase orders and receipts' },
  { key: 'receiving:receive', group: 'Orders and receiving', label: 'Receive stock against purchase orders' },
  { key: 'orders:read', group: 'Orders and receiving', label: 'See customer orders' },
  { key: 'orders:write', group: 'Orders and receiving', label: 'Create, allocate, release and cancel orders' },
  { key: 'locations:read', group: 'Setup', label: 'See warehouse locations' },
  { key: 'locations:write', group: 'Setup', label: 'Create and edit locations' },
  { key: 'items:read', group: 'Setup', label: 'See the item catalogue' },
  { key: 'items:write', group: 'Setup', label: 'Create and edit items' },
  { key: 'partners:read', group: 'Setup', label: 'See suppliers, customers and carriers' },
  { key: 'partners:write', group: 'Setup', label: 'Create and edit suppliers, customers and carriers' },
  { key: 'reasons:write', group: 'Setup', label: 'Manage reason codes' },
  { key: 'users:read', group: 'Administration', label: 'See users and roles' },
  { key: 'users:write', group: 'Administration', label: 'Create and edit users, reset passwords' },
];

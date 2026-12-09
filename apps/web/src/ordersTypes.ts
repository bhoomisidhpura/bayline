export type OrderStatus =
  | 'NEW'
  | 'ALLOCATED'
  | 'RELEASED'
  | 'PICKING'
  | 'PICKED'
  | 'PACKED'
  | 'SHIPPED'
  | 'CANCELLED';

export const orderStatusLabels: Record<OrderStatus, string> = {
  NEW: 'New',
  ALLOCATED: 'Allocated',
  RELEASED: 'Released',
  PICKING: 'Picking',
  PICKED: 'Picked',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  CANCELLED: 'Cancelled',
};

export const orderStatusBadge: Record<OrderStatus, string> = {
  NEW: '',
  ALLOCATED: 'ok',
  RELEASED: 'ok',
  PICKING: 'warn',
  PICKED: 'ok',
  PACKED: 'warn',
  SHIPPED: 'ok',
  CANCELLED: 'bad',
};

export const boardColumns: OrderStatus[] = [
  'NEW',
  'ALLOCATED',
  'RELEASED',
  'PICKING',
  'PICKED',
  'PACKED',
  'SHIPPED',
];

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  dueDate: string | null;
  customer: { code: string; name: string };
  lineCount: number;
  ordered: number;
  allocated: number;
};

export type OrderLine = {
  id: string;
  orderedQty: number;
  allocatedQty: number;
  item: { sku: string; name: string; baseUom: string; isLotTracked: boolean };
  allocations: { quantity: number; balance: { lot: string; location: { code: string } } }[];
};

export type OrderDetail = {
  id: string;
  number: string;
  status: OrderStatus;
  dueDate: string | null;
  customer: { code: string; name: string };
  lines: OrderLine[];
};

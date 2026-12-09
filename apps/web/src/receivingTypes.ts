export type PoStatus = 'OPEN' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';

export const poStatusLabels: Record<PoStatus, string> = {
  OPEN: 'Expected',
  PARTIAL: 'Receiving',
  RECEIVED: 'Complete',
  CANCELLED: 'Cancelled',
};

export const poStatusBadge: Record<PoStatus, string> = {
  OPEN: '',
  PARTIAL: 'warn',
  RECEIVED: 'ok',
  CANCELLED: 'bad',
};

export type PoSummary = {
  id: string;
  number: string;
  status: PoStatus;
  expectedDate: string | null;
  supplier: { code: string; name: string };
  lineCount: number;
  ordered: number;
  received: number;
};

export type PoLine = {
  id: string;
  orderedQty: number;
  receivedQty: number;
  item: {
    sku: string;
    name: string;
    baseUom: string;
    isLotTracked: boolean;
    isSerialTracked: boolean;
    isActive: boolean;
  };
};

export type PoReceipt = {
  id: string;
  createdAt: string;
  quantity: number;
  lot: string;
  item: { sku: string };
  toLocation: { code: string } | null;
  user: { firstName: string; lastName: string };
};

export type PoDetail = {
  id: string;
  number: string;
  status: PoStatus;
  expectedDate: string | null;
  supplier: { code: string; name: string };
  lines: PoLine[];
  receipts: PoReceipt[];
};

export function dueLabel(iso: string | null): string {
  if (!iso) return 'No date';
  const day = iso.slice(0, 10);
  const ymd = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD
  const now = new Date();
  if (day === ymd(now)) return 'Today';
  if (day === ymd(new Date(now.getTime() + 86400000))) return 'Tomorrow';
  return new Date(day + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

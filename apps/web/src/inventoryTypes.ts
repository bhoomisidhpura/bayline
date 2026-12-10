export type InvStatus = 'AVAILABLE' | 'HOLD' | 'DAMAGED' | 'QUARANTINE';
export type Mode = 'adjust' | 'move' | 'status';

export const statusLabels: Record<InvStatus, string> = {
  AVAILABLE: 'Available',
  HOLD: 'On hold',
  DAMAGED: 'Damaged',
  QUARANTINE: 'Quarantine',
};

export const statusBadge: Record<InvStatus, string> = {
  AVAILABLE: 'ok',
  HOLD: 'warn',
  DAMAGED: 'bad',
  QUARANTINE: 'bad',
};

export const movementLabels: Record<string, string> = {
  ADJUSTMENT: 'Adjustment',
  RECEIPT: 'Receipt',
  SHIPMENT: 'Shipment',
  MOVE: 'Move',
  STATUS_CHANGE: 'Status change',
};

export type Paged<T> = { data: T[]; total: number; page: number; pageSize: number };

export type BalanceRow = {
  id: string;
  lot: string;
  status: InvStatus;
  quantity: number;
  item: { sku: string; name: string; baseUom: string };
  location: { code: string };
};

export type MovementRow = {
  id: string;
  type: string;
  quantity: number;
  lot: string;
  fromStatus: InvStatus | null;
  toStatus: InvStatus | null;
  reasonCode: string | null;
  note: string | null;
  reference: string | null;
  createdAt: string;
  item: { sku: string; name: string };
  fromLocation: { code: string } | null;
  toLocation: { code: string } | null;
  user: { firstName: string; lastName: string };
};

export type Reason = { code: string; description: string };

export type ItemOption = {
  sku: string;
  name: string;
  isActive: boolean;
  isLotTracked: boolean;
  isSerialTracked: boolean;
};

/** Values the dialog opens with (used by the buttons on each stock row). */
export type Prefill = {
  mode: Mode;
  sku?: string;
  locationCode?: string;
  lot?: string;
  status?: InvStatus;
};
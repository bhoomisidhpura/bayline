export type PackStatus = 'PICKED' | 'PACKED';

export type PackOrder = {
  id: string;
  number: string;
  status: PackStatus;
  dueDate: string | null;
  customer: { name: string };
  lineCount: number;
  ordered: number;
  packed: number;
  cartons: number;
};

export type PackQueue = {
  summary: { waiting: number; unitsToPack: number; cartonsToday: number };
  orders: PackOrder[];
};

export type ScanCode = { code: string; units: number };

export type PackLine = {
  id: string;
  orderedQty: number;
  packedQty: number;
  item: { sku: string; name: string; baseUom: string; weightKg: string | null };
  scanCodes: ScanCode[];
};

export type PackCarton = {
  id: string;
  number: number;
  weightKg: string;
  createdAt: string;
  packedBy: { firstName: string; lastName: string };
  lines: { quantity: number; orderLine: { item: { sku: string; name: string } } }[];
};

export type PackDetail = {
  id: string;
  number: string;
  status: string;
  dueDate: string | null;
  customer: { name: string };
  stations: string[];
  lines: PackLine[];
  cartons: PackCarton[];
};

export type ShipmentStatus = 'OPEN' | 'SHIPPED' | 'CANCELLED';

export type DoorShipment = {
  id: string;
  number: string;
  carrier: string;
  orders: number;
  cartons: number;
  loaded: number;
};

export type Door = { code: string; shipment: DoorShipment | null };

export type ShipOverview = {
  summary: { openShipments: number; readyOrders: number; cartonsToLoad: number; shippedToday: number };
  doors: Door[];
};

export type ShipmentRow = {
  id: string;
  number: string;
  status: ShipmentStatus;
  trackingRef: string | null;
  createdAt: string;
  shippedAt: string | null;
  carrier: { code: string; name: string };
  dock: { code: string };
  orders: number;
  cartons: number;
  loaded: number;
  weightKg: number;
};

export type ShipCarton = {
  id: string;
  number: number;
  code: string;
  weightKg: number;
  loadedAt: string | null;
};

export type ShipmentDetail = {
  id: string;
  number: string;
  status: ShipmentStatus;
  trackingRef: string | null;
  createdAt: string;
  shippedAt: string | null;
  carrier: { code: string; name: string };
  dock: { code: string };
  shippedBy: { firstName: string; lastName: string } | null;
  orders: {
    id: string;
    number: string;
    dueDate: string | null;
    customer: { name: string };
    cartons: ShipCarton[];
  }[];
  totals: { orders: number; cartons: number; loaded: number; weightKg: number };
};

export type ReadyOrder = {
  id: string;
  number: string;
  dueDate: string | null;
  customer: { name: string };
  cartons: number;
  weightKg: number;
};

export type Carrier = { code: string; name: string };

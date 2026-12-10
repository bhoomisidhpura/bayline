export type ActivityRow = {
  id: string;
  type: string;
  quantity: number;
  lot: string;
  reference: string | null;
  reasonCode: string | null;
  createdAt: string;
  item: { sku: string; name: string };
  fromLocation: { code: string } | null;
  toLocation: { code: string } | null;
  user: { firstName: string; lastName: string };
};

export type DashboardData = {
  generatedAt: string;
  flow: {
    receiving: { openOrders: number; unitsExpected: number };
    putaway: { openTasks: number; openUnits: number; waitingUnits: number };
    orders: { byStatus: Record<string, number>; active: number; late: number; short: number };
    picking: { openTasks: number; openUnits: number };
    packing: { waiting: number };
    shipping: { openShipments: number; readyOrders: number };
  };
  stock: { onHand: number; reserved: number; skus: number; byStatus: Record<string, number> };
  today: { receivedUnits: number; shippedUnits: number; shipmentsShipped: number; tasksDone: number };
  activity: ActivityRow[];
};

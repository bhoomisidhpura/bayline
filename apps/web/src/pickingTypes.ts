import type { OrderStatus } from './ordersTypes';

export type PickTask = {
  id: string;
  number: number;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  plannedQuantity: number;
  quantity: number;
  lot: string;
  completedAt: string | null;
  item: { sku: string; name: string; baseUom: string };
  fromLocation: { code: string; zone: { code: string; name: string } };
  suggestedLocation: { code: string } | null;
  completedLocation: { code: string } | null;
  completedBy: { firstName: string; lastName: string } | null;
  salesOrder: { number: string; customer: { name: string } } | null;
};

export type PickOrder = {
  id: string;
  number: string;
  status: OrderStatus;
  dueDate: string | null;
  customer: { name: string };
  tasks: number;
  planned: number;
  picked: number;
};

export type PickOverview = {
  summary: {
    openTasks: number;
    openUnits: number;
    activeOrders: number;
    unsynced: number;
    doneToday: number;
  };
  orders: PickOrder[];
};

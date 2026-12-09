export type TaskStatus = 'OPEN' | 'DONE' | 'CANCELLED';

export type PutawayTask = {
  id: string;
  number: number;
  status: TaskStatus;
  plannedQuantity: number;
  quantity: number;
  lot: string;
  createdAt: string;
  completedAt: string | null;
  item: { sku: string; name: string; baseUom: string };
  fromLocation: { code: string };
  suggestedLocation: { code: string } | null;
  completedLocation: { code: string } | null;
  completedBy: { firstName: string; lastName: string } | null;
};

export type PutawaySummary = {
  open: number;
  openUnits: number;
  waiting: number;
  doneToday: number;
};

/** The first message from an API error response, for showing under a button. */
export function firstError(body: { errors?: Record<string, string[]>; message?: string }): string {
  for (const messages of Object.values(body.errors ?? {})) {
    if (Array.isArray(messages) && messages.length > 0) return String(messages[0]);
  }
  return body.message ?? 'Something went wrong. Please try again.';
}

import type { InvStatus } from './inventoryTypes';

export type CountStatus = 'OPEN' | 'SUBMITTED' | 'COMPLETED' | 'CANCELLED';

export const countLabels: Record<CountStatus, string> = {
  OPEN: 'Counting',
  SUBMITTED: 'Awaiting review',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const countBadge: Record<CountStatus, string> = {
  OPEN: '',
  SUBMITTED: 'warn',
  COMPLETED: 'ok',
  CANCELLED: 'bad',
};

export type CountSummary = {
  id: string;
  number: string;
  status: CountStatus;
  note: string | null;
  createdAt: string;
  submittedAt: string | null;
  completedAt: string | null;
  createdBy: { firstName: string; lastName: string };
  locations: number;
  lines: number;
  counted: number;
  varianceLines?: number;
};

export type CountList = {
  summary: { open: number; awaitingReview: number; completedToday: number };
  data: CountSummary[];
};

export type CountLine = {
  id: string;
  lot: string;
  status: InvStatus;
  isExtra: boolean;
  countedQty: number | null;
  expectedQty?: number | null;
  variance?: number | null;
  location: { code: string };
  item: { sku: string; name: string; baseUom: string; isLotTracked: boolean };
};

export type CountDetail = {
  id: string;
  number: string;
  status: CountStatus;
  note: string | null;
  reasonCode: string | null;
  createdAt: string;
  submittedAt: string | null;
  completedAt: string | null;
  createdBy: { firstName: string; lastName: string };
  completedBy: { firstName: string; lastName: string } | null;
  locations: string[];
  review: boolean;
  lines: CountLine[];
  totals: {
    lines: number;
    counted: number;
    varianceLines?: number;
    unitsUp?: number;
    unitsDown?: number;
  };
};

/** Every message in an API error response, so none are hidden. */
export function allErrors(body: { errors?: Record<string, string[]>; message?: string }): string[] {
  const out: string[] = [];
  for (const messages of Object.values(body.errors ?? {})) {
    if (Array.isArray(messages)) out.push(...messages.map(String));
  }
  if (out.length === 0) out.push(body.message ?? 'Something went wrong. Please try again.');
  return out;
}

export type Zone = { code: string; name: string };

export type LocationRow = {
  id: string;
  code: string;
  type: string;
  zone: Zone;
  aisle: string | null;
  bay: string | null;
  level: string | null;
  isActive: boolean;
};

export const typeLabels: Record<string, string> = {
  RECEIVING_DOCK: 'Receiving dock',
  RESERVE: 'Reserve',
  PICK_FACE: 'Pick face',
  PACK_STATION: 'Pack station',
  SHIPPING_DOCK: 'Shipping dock',
  QUARANTINE: 'Quarantine',
};
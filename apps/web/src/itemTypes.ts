export type ItemRow = {
    id: string;
    sku: string;
    name: string;
    description: string | null;
    baseUom: string;
    isLotTracked: boolean;
    isSerialTracked: boolean;
    weightKg: string | null;
    lengthCm: string | null;
    widthCm: string | null;
    heightCm: string | null;
    isActive: boolean;
    uoms: { code: string; quantity: number }[];
    barcodes: { barcode: string; uomCode: string }[];
  };
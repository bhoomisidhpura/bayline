import { z } from 'zod';

export const createShipmentSchema = z.object({
  carrierCode: z
    .string({ required_error: 'Choose a carrier' })
    .trim()
    .toUpperCase()
    .min(1, 'Choose a carrier'),
  dockCode: z
    .string({ required_error: 'Choose a dock door' })
    .trim()
    .toUpperCase()
    .min(1, 'Choose a dock door'),
});

export const addOrderSchema = z.object({
  orderId: z.string({ required_error: 'Choose an order' }).uuid('Choose an order'),
});

export const cartonCodeSchema = z.object({
  code: z
    .string({ required_error: 'Scan a carton label' })
    .trim()
    .toUpperCase()
    .min(1, 'Scan a carton label')
    .max(40, 'That is not a carton label'),
});

export const shipSchema = z.object({
  trackingRef: z
    .string()
    .trim()
    .max(60, 'Maximum 60 characters')
    .optional()
    .transform((v) => (v ? v : null)),
});

export type CreateShipmentInput = z.output<typeof createShipmentSchema>;
export type ShipInput = z.output<typeof shipSchema>;

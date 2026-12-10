import { z } from 'zod';

export const flightTelemetrySchema = z.object({
  flightNumber: z.string().regex(/^[A-Z0-9]{2,3}\s?\d{1,4}$/),
  timestamp: z.string().datetime(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitudeMeters: z.number().min(0).max(20_000),
  speedKph: z.number().min(0).max(1_500),
  headingDegrees: z.number().min(0).max(360),
});

export const orderLineSchema = z.object({
  productId: z.string().min(1).max(80),
  quantity: z.number().int().min(1).max(10),
});

export const orderRequestSchema = z.object({
  flightId: z.string().min(3).max(80),
  seat: z.string().regex(/^\d{1,2}[A-Z]$/),
  lines: z.array(orderLineSchema).min(1).max(12),
  idempotencyKey: z.string().uuid(),
});

export const assistanceRequestSchema = z.object({
  flightId: z.string().min(3).max(80),
  seat: z.string().regex(/^\d{1,2}[A-Z]$/),
  category: z.enum(['general', 'medical', 'accessibility']),
});

export const assistantRequestSchema = z.object({
  question: z.string().trim().min(1).max(600),
  flight: z.object({
    flightNumber: z.string().min(2).max(16),
    origin: z.string().min(2).max(100),
    destination: z.string().min(2).max(100),
    altitude: z.number().min(0).max(20_000),
    speed: z.number().min(0).max(1_500),
    eta: z.string().max(20),
  }),
});

export type FlightTelemetry = z.infer<typeof flightTelemetrySchema>;
export type OrderRequest = z.infer<typeof orderRequestSchema>;
export type AssistanceRequest = z.infer<typeof assistanceRequestSchema>;
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

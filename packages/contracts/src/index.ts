import { z } from 'zod';

export const identifierSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const seatSchema = z.string().regex(/^\d{1,2}[A-Z]$/);
export const localeSchema = z.enum(['ES', 'EN', 'FR', 'IS']);
export const roleSchema = z.enum(['passenger', 'crew', 'admin', 'telemetry']);
export const identitySchema = z
  .object({
    subject: z.string().min(1).max(255),
    role: roleSchema,
    flightId: identifierSchema,
    seat: seatSchema.optional(),
    displayName: z.string().trim().min(1).max(80).optional(),
  })
  .refine((value) => value.role !== 'passenger' || Boolean(value.seat), { path: ['seat'] });
export const sessionRequestSchema = z.object({ role: roleSchema, seat: seatSchema.optional() });
export const sessionResponseSchema = z.object({ token: z.string(), identity: identitySchema });

const flightNumberSchema = z.string().regex(/^[A-Z0-9]{2,3}\s?\d{1,4}$/);
const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const coordinatesSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const destinationGuideSchema = z.object({
  name: z.string().trim().min(1).max(100),
  summary: z.string().trim().min(1).max(1000),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
  highlights: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().min(1).max(500),
      }),
    )
    .max(12),
});
export const flightDefinitionSchema = z.object({
  flightNumber: flightNumberSchema,
  origin: z.string().trim().min(1).max(100),
  destination: z.string().trim().min(1).max(100),
  originCode: z.string().regex(/^[A-Z]{3}$/),
  destinationCode: z.string().regex(/^[A-Z]{3}$/),
  departure: clockSchema,
  arrival: clockSchema,
  originCoordinates: coordinatesSchema,
  destinationCoordinates: coordinatesSchema,
  destinationGuide: destinationGuideSchema,
  icao24: z
    .string()
    .regex(/^[A-Fa-f0-9]{6}$/)
    .transform((value) => value.toLowerCase())
    .optional(),
  callsign: z
    .string()
    .regex(/^[A-Z0-9]{2,12}$/)
    .optional(),
});
export const flightTelemetrySchema = z.object({
  flightNumber: flightNumberSchema,
  timestamp: z.iso.datetime({ offset: true }),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitudeMeters: z.number().min(-1000).max(20000),
  speedKph: z.number().min(0).max(1500),
  headingDegrees: z.number().min(0).lt(360),
  outsideTemperature: z.number().min(-120).max(80).optional(),
});
export const flightSnapshotSchema = flightDefinitionSchema
  .omit({ destinationGuide: true, icao24: true, callsign: true })
  .extend({
    id: identifierSchema,
    progress: z.number().min(0).max(100).nullable(),
    altitude: z.number().nullable(),
    speed: z.number().nullable(),
    outsideTemperature: z.number().nullable(),
    eta: z.string().nullable(),
    coordinates: coordinatesSchema.nullable(),
    updatedAt: z.iso.datetime().nullable(),
  });
export const flightResponseSchema = z.object({
  flight: flightSnapshotSchema,
  destination: destinationGuideSchema,
  telemetrySource: z.enum(['demo', 'live', 'unavailable']),
  telemetry: flightTelemetrySchema.nullable(),
});
export const flightRecordSchema = flightDefinitionSchema.extend({ id: identifierSchema });

export const orderLineSchema = z.object({
  productId: identifierSchema,
  quantity: z.number().int().min(1).max(10),
});
const operationRequestSchema = z.object({
  flightId: identifierSchema,
  seat: seatSchema,
  idempotencyKey: z.uuid(),
});
export const orderRequestSchema = operationRequestSchema.extend({
  lines: z
    .array(orderLineSchema)
    .min(1)
    .max(12)
    .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length),
});
export const assistanceCategorySchema = z.enum(['general', 'medical', 'accessibility']);
export const assistanceRequestSchema = operationRequestSchema.extend({
  category: assistanceCategorySchema,
});
const operationSchema = operationRequestSchema
  .omit({ idempotencyKey: true })
  .extend({ id: z.uuid(), createdAt: z.iso.datetime() });
export const orderStatusSchema = z.enum(['pending', 'accepted', 'fulfilled', 'cancelled']);
export const assistanceStatusSchema = z.enum(['open', 'acknowledged', 'resolved']);
export const orderResultSchema = operationSchema.extend({
  status: orderStatusSchema,
  lines: z.array(orderLineSchema.extend({ name: z.string(), unitPrice: z.number() })),
  total: z.number().nonnegative(),
});
export const assistanceResultSchema = operationSchema.extend({
  status: assistanceStatusSchema,
  category: assistanceCategorySchema,
});
export const operationsResponseSchema = z.object({
  orders: z.array(orderResultSchema),
  assistance: z.array(assistanceResultSchema),
});
export const orderUpdateSchema = z.object({ status: orderStatusSchema.exclude(['pending']) });
export const assistanceUpdateSchema = z.object({
  status: assistanceStatusSchema.exclude(['open']),
});

const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const mediaUrl = z.union([
  httpsUrl,
  z
    .string()
    .max(2048)
    .regex(/^\/[A-Za-z0-9][A-Za-z0-9/._-]*$/)
    .refine((value) => !value.split('/').includes('..')),
]);
export const catalogItemSchema = z.object({
  id: identifierSchema,
  title: z.string().trim().min(1).max(150),
  description: z.string().trim().min(1).max(1200),
  genre: z.string().trim().min(1).max(80),
  durationMinutes: z.number().int().min(1).max(600),
  year: z.number().int().min(1888).max(2100),
  creator: z.string().trim().min(1).max(150),
  license: z.string().trim().min(1).max(100),
  licenseUrl: httpsUrl,
  sourceUrl: httpsUrl,
  streamUrl: mediaUrl,
  posterUrl: mediaUrl.optional(),
  subtitles: z
    .array(
      z.object({
        language: z.string().regex(/^[A-Za-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/),
        label: z.string().trim().min(1).max(40),
        url: mediaUrl,
      }),
    )
    .max(24)
    .optional(),
});
export const menuItemSchema = z.object({
  id: identifierSchema,
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().min(1).max(500),
  price: z.number().min(0).max(1000).multipleOf(0.01),
  category: z.enum(['Comida', 'Bebidas', 'Dulces']),
  icon: z.string().max(16).optional(),
  available: z.boolean(),
});
export const assistantRequestSchema = z.object({
  question: z.string().trim().min(1).max(600),
  locale: localeSchema.default('ES'),
});
export const assistantResponseSchema = z.object({
  answer: z.string(),
  source: z.enum(['gemini', 'demo']),
});

const rtcKindSchema = z.enum(['chat', 'audio', 'video']);
export const peerSignalSchema = z.union([
  z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().min(1).max(16000) }),
  z.object({
    type: z.literal('ice'),
    candidate: z.object({
      candidate: z.string().max(2048),
      sdpMid: z.string().max(100).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(100).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    }),
  }),
  z.object({
    type: z.enum(['invite', 'accept', 'decline', 'hangup']),
    kind: rtcKindSchema.optional(),
  }),
]);
const envelopeSchema = z.object({
  to: seatSchema,
  signal: peerSignalSchema,
  sessionId: z.uuid().optional(),
});
export const signalRequestSchema = envelopeSchema.extend({ action: z.literal('signal') });
export const signalEventSchema = envelopeSchema.extend({
  type: z.literal('signal'),
  from: seatSchema,
});
export const realtimeTicketSchema = z.object({
  ticket: z.string(),
  expiresAt: z.iso.datetime(),
  iceServers: z.array(
    z.object({
      urls: z.array(z.string()),
      username: z.string().optional(),
      credential: z.string().optional(),
    }),
  ),
});

export type Identity = z.infer<typeof identitySchema>;
export type Locale = z.infer<typeof localeSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type FlightDefinition = z.infer<typeof flightDefinitionSchema>;
export type FlightRecord = z.infer<typeof flightRecordSchema>;
export type FlightTelemetry = z.infer<typeof flightTelemetrySchema>;
export type FlightResponse = z.infer<typeof flightResponseSchema>;
export type OrderRequest = z.infer<typeof orderRequestSchema>;
export type OrderResult = z.infer<typeof orderResultSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type AssistanceRequest = z.infer<typeof assistanceRequestSchema>;
export type AssistanceResult = z.infer<typeof assistanceResultSchema>;
export type AssistanceStatus = z.infer<typeof assistanceStatusSchema>;
export type CatalogItem = z.infer<typeof catalogItemSchema>;
export type MenuItem = z.infer<typeof menuItemSchema>;
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;
export type AssistantResponse = z.infer<typeof assistantResponseSchema>;
export type PeerSignal = z.infer<typeof peerSignalSchema>;
export type SignalRequest = z.infer<typeof signalRequestSchema>;
export type SignalEvent = z.infer<typeof signalEventSchema>;
export type RealtimeTicket = z.infer<typeof realtimeTicketSchema>;

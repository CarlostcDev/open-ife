import {
  EventBridgeClient,
  PutEventsCommand,
  type PutEventsRequestEntry,
} from '@aws-sdk/client-eventbridge';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import {
  assistanceResultSchema,
  orderResultSchema,
} from '../../../packages/contracts/src/index.js';

interface EventRecord {
  readonly eventID?: string;
  readonly dynamodb?: {
    readonly SequenceNumber?: string;
    readonly NewImage?: Record<string, AttributeValue>;
    readonly OldImage?: Record<string, AttributeValue>;
  };
}

const client = new EventBridgeClient({});

function attributes(
  image: Record<string, AttributeValue> | undefined,
): Record<string, unknown> | undefined {
  const item = image?.['value']?.M?.['item']?.M;
  return item
    ? Object.fromEntries(Object.entries(item).map(([field, value]) => [field, value.S]))
    : undefined;
}

function operation(record: EventRecord, bus: string): PutEventsRequestEntry | undefined {
  const image = record.dynamodb?.NewImage;
  const key = image?.['sk'];
  if (!image || !key || !('S' in key) || !key.S) return;
  const kind = key.S.startsWith('ORDER#')
    ? 'Order'
    : key.S.startsWith('ASSISTANCE#')
      ? 'Assistance'
      : undefined;
  if (!kind) return;
  const schema =
    kind === 'Order'
      ? orderResultSchema.pick({ id: true, flightId: true, seat: true, status: true })
      : assistanceResultSchema.pick({ id: true, flightId: true, seat: true, status: true });
  const next = schema.safeParse(attributes(image));
  const before = schema.safeParse(attributes(record.dynamodb?.OldImage));
  if (!next.success || (before.success && before.data.status === next.data.status)) return;
  return {
    Source: 'openife.operations',
    DetailType: kind + (before.success ? 'StatusChanged' : 'Created'),
    EventBusName: bus,
    Detail: JSON.stringify({
      eventId: record.eventID,
      id: next.data.id,
      flightId: next.data.flightId,
      seat: next.data.seat,
      status: next.data.status,
    }),
  };
}

export async function handler(event: {
  readonly Records: readonly EventRecord[];
}): Promise<{ batchItemFailures: { itemIdentifier: string }[] }> {
  const bus = process.env['EVENT_BUS_NAME'];
  const batchItemFailures: { itemIdentifier: string }[] = [];
  if (!bus) return { batchItemFailures };
  const entries = event.Records.flatMap((record) => {
    const itemIdentifier = record.dynamodb?.SequenceNumber;
    if (!itemIdentifier) return [];
    const entry = operation(record, bus);
    return entry ? [{ entry, itemIdentifier }] : [];
  });

  for (let offset = 0; offset < entries.length; offset += 10) {
    const batch = entries.slice(offset, offset + 10);
    try {
      const result = await client.send(
        new PutEventsCommand({ Entries: batch.map(({ entry }) => entry) }),
      );
      batch.forEach(({ itemIdentifier }, index) => {
        if (!result.Entries?.[index]?.EventId) batchItemFailures.push({ itemIdentifier });
      });
    } catch {
      batchItemFailures.push(...batch.map(({ itemIdentifier }) => ({ itemIdentifier })));
    }
  }
  return { batchItemFailures };
}

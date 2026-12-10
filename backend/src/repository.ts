import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

function table(): string {
  const value = process.env.DATA_TABLE;
  if (!value) throw new Error('DATA_TABLE is not configured');
  return value;
}

export async function putRecord(pk: string, sk: string, value: Record<string, unknown>): Promise<void> {
  await client.send(new PutCommand({ TableName: table(), Item: { pk, sk, ...value, updatedAt: new Date().toISOString() }, ConditionExpression: 'attribute_not_exists(pk) AND attribute_not_exists(sk)' }));
}

export async function getRecord<T>(pk: string, sk: string): Promise<T | null> {
  const result = await client.send(new GetCommand({ TableName: table(), Key: { pk, sk }, ConsistentRead: true }));
  return (result.Item as T | undefined) ?? null;
}

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  paginateQuery,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import { active, type Key, type Row, type Store } from './store.js';

export class DynamoStore implements Store {
  private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });

  constructor(private readonly table: string) {}

  async get<T>(key: Key): Promise<Row<T> | undefined> {
    const result = await this.client.send(
      new GetCommand({ TableName: this.table, Key: { ...key }, ConsistentRead: true }),
    );
    const row = result.Item as Row<T> | undefined;
    return row && active(row) ? row : undefined;
  }

  async list<T>(partition: string, prefix: string): Promise<readonly Row<T>[]> {
    const rows: Row<T>[] = [];
    for await (const page of paginateQuery(
      { client: this.client },
      {
        TableName: this.table,
        KeyConditionExpression: '#pk = :partition AND begins_with(#sk, :prefix)',
        ExpressionAttributeNames: { '#pk': 'pk', '#sk': 'sk' },
        ExpressionAttributeValues: { ':partition': partition, ':prefix': prefix },
        ConsistentRead: true,
      },
    )) {
      for (const item of (page.Items ?? []) as Row<T>[]) if (active(item)) rows.push(item);
    }
    return rows;
  }

  async put<T>(
    key: Key,
    value: T,
    expectedRevision?: string | null,
    expiresAt?: number,
  ): Promise<boolean> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.table,
          Item: { ...key, value, revision: randomUUID(), ...(expiresAt ? { expiresAt } : {}) },
          ConditionExpression:
            expectedRevision === null
              ? 'attribute_not_exists(#pk) OR #expires <= :now'
              : expectedRevision
                ? '#rev = :revision'
                : undefined,
          ExpressionAttributeNames:
            expectedRevision === null
              ? { '#pk': 'pk', '#expires': 'expiresAt' }
              : expectedRevision
                ? { '#rev': 'revision' }
                : undefined,
          ExpressionAttributeValues:
            expectedRevision === null
              ? { ':now': Math.floor(Date.now() / 1000) }
              : expectedRevision
                ? { ':revision': expectedRevision }
                : undefined,
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false;
      throw error;
    }
  }

  async remove(key: Key, expectedRevision?: string): Promise<boolean> {
    try {
      await this.client.send(
        new DeleteCommand({
          TableName: this.table,
          Key: { ...key },
          ConditionExpression: expectedRevision ? '#rev = :revision' : undefined,
          ExpressionAttributeNames: expectedRevision ? { '#rev': 'revision' } : undefined,
          ExpressionAttributeValues: expectedRevision
            ? { ':revision': expectedRevision }
            : undefined,
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false;
      throw error;
    }
  }

  async take<T>(key: Key): Promise<Row<T> | undefined> {
    const result = await this.client.send(
      new DeleteCommand({ TableName: this.table, Key: { ...key }, ReturnValues: 'ALL_OLD' }),
    );
    const row = result.Attributes as Row<T> | undefined;
    return row && active(row) ? row : undefined;
  }
}

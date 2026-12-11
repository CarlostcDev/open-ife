import { z } from 'zod';

export interface Key {
  readonly pk: string;
  readonly sk: string;
}
export interface Row<T> extends Key {
  readonly revision: string;
  readonly value: T;
  readonly expiresAt?: number;
}

export interface Store {
  get<T>(key: Key): Promise<Row<T> | undefined>;
  list<T>(partition: string, prefix: string): Promise<readonly Row<T>[]>;
  put<T>(
    key: Key,
    value: T,
    expectedRevision?: string | null,
    expiresAt?: number,
  ): Promise<boolean>;
  remove(key: Key, expectedRevision?: string): Promise<boolean>;
  take<T>(key: Key): Promise<Row<T> | undefined>;
}

export const rowSchema = z.object({
  pk: z.string(),
  sk: z.string(),
  revision: z.uuid(),
  value: z.unknown(),
  expiresAt: z.number().int().positive().optional(),
});

export function active(row: Row<unknown>): boolean {
  return row.expiresAt === undefined || row.expiresAt > Math.floor(Date.now() / 1000);
}

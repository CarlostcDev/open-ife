import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { active, rowSchema, type Key, type Row, type Store } from './store.js';

function index(key: Key): string {
  return JSON.stringify([key.pk, key.sk]);
}

export class FileStore implements Store {
  private serial: Promise<unknown> = Promise.resolve();

  private constructor(
    private rows: Map<string, Row<unknown>>,
    private readonly path?: string,
  ) {}

  static async open(path?: string): Promise<FileStore> {
    let rows: Row<unknown>[] = [];
    if (path) {
      try {
        rows = z.array(rowSchema).parse(JSON.parse(await readFile(path, 'utf8')));
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      }
    }
    return new FileStore(new Map(rows.filter(active).map((row) => [index(row), row])), path);
  }

  async get<T>(key: Key): Promise<Row<T> | undefined> {
    await this.serial;
    const row = this.rows.get(index(key)) as Row<T> | undefined;
    return row && active(row) ? structuredClone(row) : undefined;
  }

  async list<T>(partition: string, prefix: string): Promise<readonly Row<T>[]> {
    await this.serial;
    return [...this.rows.values()]
      .filter((row) => row.pk === partition && row.sk.startsWith(prefix) && active(row))
      .map((row) => structuredClone(row) as Row<T>);
  }

  put<T>(
    key: Key,
    value: T,
    expectedRevision?: string | null,
    expiresAt?: number,
  ): Promise<boolean> {
    return this.change((rows) => {
      const current = rows.get(index(key));
      if (expectedRevision === null && current) return false;
      if (typeof expectedRevision === 'string' && current?.revision !== expectedRevision)
        return false;
      rows.set(index(key), {
        ...key,
        value: structuredClone(value),
        revision: randomUUID(),
        expiresAt,
      });
      return true;
    });
  }

  remove(key: Key, expectedRevision?: string): Promise<boolean> {
    return this.change((rows) => {
      if (expectedRevision !== undefined && rows.get(index(key))?.revision !== expectedRevision)
        return false;
      return rows.delete(index(key));
    });
  }

  take<T>(key: Key): Promise<Row<T> | undefined> {
    return this.change((rows) => {
      const row = rows.get(index(key));
      rows.delete(index(key));
      return row ? (structuredClone(row) as Row<T>) : undefined;
    });
  }

  private change<T>(update: (rows: Map<string, Row<unknown>>) => T): Promise<T> {
    const task = this.serial.then(async () => {
      const rows = new Map([...this.rows].filter(([, row]) => active(row)));
      const result = update(rows);
      if (this.path) {
        await mkdir(dirname(this.path), { recursive: true });
        const temporary = this.path + '.' + randomUUID() + '.tmp';
        try {
          await writeFile(temporary, JSON.stringify([...rows.values()]), { mode: 0o600 });
          await rename(temporary, this.path);
        } finally {
          await rm(temporary, { force: true });
        }
      }
      this.rows = rows;
      return result;
    });
    this.serial = task.catch(() => undefined);
    return task;
  }
}

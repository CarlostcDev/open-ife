import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { marshall } from '@aws-sdk/util-dynamodb';
import { initializeDemo } from '../backend/src/features/content.js';
import { FileStore } from '../backend/src/storage/file-store.js';
import type { CatalogItem } from '../packages/contracts/src/index.js';

async function buildSeed(): Promise<void> {
  const root = join('dist', 'academy', 'seed');
  await mkdir(join(root, 'catalog'), { recursive: true });
  const store = await FileStore.open();
  await initializeDemo(store);
  const definitions = [
    ...await store.list('FLEET', 'FLIGHT#'),
    ...await store.list('CONTENT', 'MENU#'),
  ];
  for (const [index, row] of definitions.entries()) {
    await writeFile(join(root, 'dynamo-' + index + '.json'), JSON.stringify(marshall(row, { removeUndefinedValues: true })));
  }
  for (const { value: film } of await store.list<CatalogItem>('CONTENT', 'CATALOG#')) {
    await writeFile(join(root, 'catalog', film.id + '.json'), JSON.stringify(film));
  }
}

void buildSeed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Seed generation failed.');
  process.exitCode = 1;
});

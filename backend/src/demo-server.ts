import { resolve } from 'node:path';
import { startDemo } from './demo.js';

async function run(): Promise<void> {
  const port = Number(process.env['OPENIFE_PORT'] ?? '4300');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid OPENIFE_PORT');
  const file = process.env['OPENIFE_DEMO_DATA_FILE'] ?? 'output/demo/state.json';
  const demo = await startDemo({ port, dataFile: file ? resolve(file) : undefined });
  console.log('OpenIFE demo API · http://127.0.0.1:' + demo.port);
  const stop = (): void => {
    void demo.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'OpenIFE demo API failed');
  process.exitCode = 1;
});

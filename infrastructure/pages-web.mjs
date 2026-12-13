import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const dist = join(root, 'dist');
const output = join(dist, 'pages');

function pagesBase(value) {
  if (!value.startsWith('/') || value.startsWith('//')) {
    throw new Error('OPENIFE_PAGES_BASE_PATH must be an absolute site path');
  }
  if (value === '/') return value;
  const segments = value.replace(/^\/|\/$/g, '').split('/');
  if (segments.some((part) => !/^[\w.-]+$/.test(part) || part === '.' || part === '..')) {
    throw new Error('OPENIFE_PAGES_BASE_PATH contains an invalid segment');
  }
  return `/${segments.join('/')}/`;
}

const base = pagesBase(process.env.OPENIFE_PAGES_BASE_PATH?.trim() || '/open-ife/');
const runtime = { mode: 'preview', routing: 'hash' };

mkdirSync(dist, { recursive: true });
if (realpathSync(dist) !== dist) throw new Error('Build directory must be inside the workspace');
const work = mkdtempSync(join(dist, 'pages-build-'));

try {
  const artifact = join(work, 'site');
  const clients = [
    ['passenger', ''],
    ['crew', 'crew/'],
    ['administration', 'admin/'],
  ];
  for (const [name, path] of clients) {
    const build = join(work, name);
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js'),
        'build',
        name,
        '--base-href',
        base + path,
        '--output-path',
        build,
      ],
      { cwd: root, stdio: 'inherit' },
    );
    const destination = join(artifact, path);
    cpSync(join(build, 'browser'), destination, { recursive: true });
    writeFileSync(
      join(destination, 'openife.config.json'),
      `${JSON.stringify(runtime, null, 2)}\n`,
    );
  }
  if (existsSync(output)) {
    if (!lstatSync(output).isDirectory() || realpathSync(output) !== output) {
      throw new Error('Refusing to replace an unexpected GitHub Pages output');
    }
    rmSync(output, { recursive: true });
  }
  renameSync(artifact, output);
  console.log(`GitHub Pages artifact: ${output}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

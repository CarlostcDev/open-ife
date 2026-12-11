import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { crc32, inflateRawSync } from 'node:zlib';
import { parse } from 'yaml';

const directory = fileURLToPath(new URL('../dist/infrastructure/', import.meta.url));
const [template, spec, manifest] = await Promise.all(
  ['template.yaml', 'openapi.yaml', 'manifest.json'].map(async (file) =>
    parse(await readFile(path.join(directory, file), 'utf8')),
  ),
);
const temporary = await mkdtemp(path.join(tmpdir(), 'openife-lambda-'));
const extracted = [];

function checkReferences(value) {
  if (!value || typeof value !== 'object') return;
  if ('$ref' in value) {
    assert.match(value.$ref, /^#\//);
    const target = value.$ref.slice(2).split('/').reduce((node, key) => node?.[key], spec);
    assert.ok(target, `Missing OpenAPI reference ${value.$ref}`);
  }
  for (const child of Object.values(value)) checkReferences(child);
}

function unpackHandler(archive, fileName) {
  const end = archive.length - 22;
  assert.equal(archive.readUInt32LE(end), 0x06054b50);
  const count = archive.readUInt16LE(end + 10);
  let offset = archive.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    assert.equal(archive.readUInt32LE(offset), 0x02014b50);
    const nameLength = archive.readUInt16LE(offset + 28);
    const name = archive.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name === fileName) {
      const local = archive.readUInt32LE(offset + 42);
      assert.equal(archive.readUInt32LE(local), 0x04034b50);
      const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
      const size = archive.readUInt32LE(offset + 20);
      const result = inflateRawSync(archive.subarray(start, start + size));
      assert.equal(result.length, archive.readUInt32LE(offset + 24));
      assert.equal(crc32(result), archive.readUInt32LE(offset + 16));
      return result;
    }
    offset += 46 + nameLength + archive.readUInt16LE(offset + 30) + archive.readUInt16LE(offset + 32);
  }
  throw new Error(`Missing archive entry ${fileName}`);
}

try {
  checkReferences(spec);
  const gatewayPaths = template.Resources.RestApi.Properties.DefinitionBody.paths;
  assert.deepEqual(Object.keys(spec.paths).sort(), Object.keys(gatewayPaths).sort());
  for (const [route, gateway] of Object.entries(gatewayPaths)) {
    for (const [method, operation] of Object.entries(spec.paths[route])) {
      if (operation.operationId) {
        assert.equal(gateway[method].operationId, operation.operationId);
        assert.equal(gateway[method]['x-amazon-apigateway-integration'].type, 'aws_proxy');
      }
    }
  }

  const functions = Object.values(template.Resources).filter((resource) =>
    resource.Type === 'AWS::Serverless::Function',
  );
  assert.equal(manifest.archives.length, functions.length);
  const routeSource = template.Resources.WebRouteFunction.Properties.FunctionCode;
  const route = runInNewContext(routeSource + '\nhandler;', {}, { timeout: 500 });
  assert.equal(route({ request: { uri: '/' } }).uri, '/index.html');
  assert.equal(route({ request: { uri: '/crew' } }).headers.location.value, '/crew/');
  assert.equal(route({ request: { uri: '/admin/flight/edit' } }).uri, '/admin/index.html');
  assert.equal(route({ request: { uri: '/crew/openife.config.json' } }).uri, '/crew/openife.config.json');

  process.env.DATA_TABLE = 'openife-artifact-check';
  process.env.CATALOG_BUCKET = 'openife-artifact-check';
  process.env.AUTH_ISSUER = 'https://identity.example.invalid';
  process.env.AUTH_AUDIENCE = 'openife-artifact-check';
  for (const entry of manifest.archives) {
    assert.ok(functions.some(({ Properties }) => Properties.CodeUri === entry.file && Properties.Handler === entry.handler));
    assert.match(entry.handler, /^[a-z-]+\.handler$/);
    const archive = await readFile(path.join(directory, entry.file));
    assert.equal(createHash('sha256').update(archive).digest('hex'), entry.sha256);
    const name = entry.handler.replace(/\.handler$/, '.cjs');
    const handlerPath = path.join(temporary, name);
    await writeFile(handlerPath, unpackHandler(archive, name));
    extracted.push(handlerPath);
    const module = await import(pathToFileURL(handlerPath).href);
    assert.equal(typeof module.default.handler, 'function');
    if (entry.handler === 'api.handler') {
      const requestContext = { requestId: 'artifact-check' };
      const response = await module.default.handler({ httpMethod: 'GET', path: '/health', requestContext });
      assert.equal(response.statusCode, 200);
      assert.deepEqual(JSON.parse(response.body), { status: 'ok', mode: 'production' });
      const session = await module.default.handler({ httpMethod: 'GET', path: '/session', requestContext });
      assert.equal(session.statusCode, 401);
    }
  }
  console.log(`Verificados ${functions.length} ZIP y ${Object.keys(gatewayPaths).length} rutas OpenAPI`);
} finally {
  await Promise.all(extracted.map((file) => unlink(file)));
  await rmdir(temporary);
}

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parse } from 'yaml';
import { encodeZip } from './zip.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'infrastructure');
const output = path.join(root, 'dist', 'infrastructure');
const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head']);
const lambdaUri = {
  'Fn::Sub': 'arn:${AWS::Partition}:apigateway:${AWS::Region}:lambda:path/2015-03-31/functions/${RestFunction.Arn}/invocations',
};

async function buildZip(name) {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [`backend/src/handlers/${name}.ts`],
    outfile: path.join(output, `${name}.cjs`),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    legalComments: 'external',
    write: false,
  });
  const files = result.outputFiles.filter((file) => file.contents.length);
  const archive = encodeZip(files.map((file) => ({
    name: path.basename(file.path),
    data: Buffer.from(file.contents),
  })));
  await writeFile(path.join(output, `${name}.zip`), archive);
  return {
    file: `${name}.zip`,
    handler: `${name}.handler`,
    sha256: createHash('sha256').update(archive).digest('hex'),
  };
}

function gatewayPaths(spec) {
  return Object.fromEntries(Object.entries(spec.paths).map(([route, definition]) => {
    const operations = Object.entries(definition).filter(([method]) => methods.has(method));
    const parameters = [...route.matchAll(/\{([^}]+)\}/g)].map(([, name]) => ({
      name,
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }));
    return [route, Object.fromEntries(operations.map(([method, operation]) => [method, {
      operationId: operation.operationId,
      parameters,
      responses: { '200': { description: 'Lambda proxy response' } },
      'x-amazon-apigateway-integration': { type: 'aws_proxy', httpMethod: 'POST', uri: lambdaUri },
    }]))];
  }));
}

const [templateText, specText] = await Promise.all([
  readFile(path.join(source, 'template.yaml'), 'utf8'),
  readFile(path.join(source, 'openapi.yaml'), 'utf8'),
]);
const template = parse(templateText);
const spec = parse(specText);
const appApi = template.Resources.RestApi.Properties.DefinitionBody;
appApi.paths = gatewayPaths(spec);

const handlers = Object.values(template.Resources)
  .filter((resource) => resource.Type === 'AWS::Serverless::Function')
  .map((resource) => resource.Properties.Handler.split('.')[0]);

await mkdir(output, { recursive: true });
const archives = await Promise.all(handlers.map(buildZip));
await Promise.all([
  writeFile(path.join(output, 'template.yaml'), `${JSON.stringify(template, null, 2)}\n`),
  writeFile(path.join(output, 'openapi.yaml'), specText),
  writeFile(path.join(output, 'manifest.json'), `${JSON.stringify({ archives }, null, 2)}\n`),
]);

for (const item of archives) console.log(`${item.sha256}  ${item.file}`);

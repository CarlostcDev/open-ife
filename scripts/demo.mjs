import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { extname, resolve, sep } from 'node:path';

const port = Number(process.env.OPENIFE_DEMO_PORT ?? 4200);
const apiPort = Number(process.env.OPENIFE_PORT ?? 4300);
const address = '127.0.0.1';
const devApi = spawn(process.execPath, ['--import', 'tsx', 'backend/src/demo-server.ts'], {
  env: { ...process.env, OPENIFE_PORT: String(apiPort) }, stdio: 'inherit',
});
const routes = new Map([['crew', 'crew'], ['admin', 'administration']]);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
};
const runtime = JSON.stringify({ mode: 'demo', apiUrl: '/api', websocketUrl: '/realtime' });

const server = createServer((incoming, outgoing) => {
  const url = new URL(incoming.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const upstream = request({ hostname: address, port: apiPort, path: incoming.url, method: incoming.method, headers: incoming.headers }, (reply) => {
      outgoing.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(outgoing);
    });
    upstream.on('error', () => {
      outgoing.writeHead(503, { 'content-type': 'application/json' });
      outgoing.end(JSON.stringify({ code: 'DEMO_API_STARTING' }));
    });
    incoming.pipe(upstream);
    return;
  }
  if (url.pathname.endsWith('/openife.config.json')) {
    outgoing.writeHead(200, { 'content-type': 'application/json' });
    outgoing.end(runtime);
    return;
  }
  void serve(url, outgoing).catch(() => { outgoing.writeHead(404); outgoing.end(); });
});

async function serve(url, outgoing) {
  const [, prefix = ''] = url.pathname.split('/');
  const app = routes.get(prefix);
  if (app && url.pathname === '/' + prefix) {
    outgoing.writeHead(308, { location: url.pathname + '/' });
    outgoing.end();
    return;
  }
  const root = resolve('dist', app ?? 'passenger', 'browser');
  const relative = decodeURIComponent(app ? url.pathname.slice(prefix.length + 2) : url.pathname.slice(1));
  const file = resolve(root, relative && extname(relative) ? relative : 'index.html');
  if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) {
    outgoing.writeHead(404);
    outgoing.end();
    return;
  }
  outgoing.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(outgoing);
}

server.on('upgrade', (incoming, client, head) => {
  client.on('error', () => client.destroy());
  const url = new URL(incoming.url ?? '/', 'http://localhost');
  if (url.pathname !== '/realtime') { client.destroy(); return; }
  const upstream = connect(apiPort, address, () => {
    if (client.destroyed) { upstream.destroy(); return; }
    const requestLine = (incoming.method ?? 'GET') + ' ' + incoming.url + ' HTTP/' + incoming.httpVersion;
    const headers = [];
    for (let index = 0; index < incoming.rawHeaders.length; index += 2) headers.push(incoming.rawHeaders[index] + ': ' + incoming.rawHeaders[index + 1]);
    upstream.write([requestLine, ...headers, '', ''].join('\r\n'));
    if (head.length) upstream.write(head);
    client.pipe(upstream).pipe(client);
  });
  client.once('close', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
});
server.on('error', (error) => { console.error(error.message); devApi.kill(); process.exitCode = 1; });
devApi.on('exit', (code) => { server.close(); if (code) process.exitCode = code; });
for (const event of ['SIGINT', 'SIGTERM']) process.on(event, () => { devApi.kill(); server.close(); });
server.listen(port, address, () => console.log('OpenIFE demo: http://localhost:' + port));

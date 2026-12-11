import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [apiUrl, websocketUrl, authority, clientId, cognitoDomain] = process.argv.slice(2);
const https = (value) => value && new URL(value).protocol === 'https:';
if (!https(apiUrl) || !https(authority) || !clientId || !https(cognitoDomain)) {
  throw new Error('npm run build:academy -- <REST URL> <WebSocket URL or -> <issuer> <client ID> <Cognito hosted origin>');
}
if (websocketUrl !== '-' && (!websocketUrl || new URL(websocketUrl).protocol !== 'wss:')) {
  throw new Error('Expected wss: WebSocket URL or -');
}

const runtime = {
  mode: 'production',
  apiUrl,
  websocketUrl: websocketUrl === '-' ? undefined : websocketUrl,
  oidc: { authority, clientId, scope: 'openid', cognitoDomain },
};
const base = new URL(apiUrl).pathname.replace(/\/$/, '') + '/app/';
for (const [name, path] of [['passenger', ''], ['crew', 'crew/'], ['administration', 'admin/']]) {
  const output = join('dist', 'academy', name);
  execFileSync(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', name, '--base-href', base + path, '--output-path', output], { stdio: 'inherit' });
  writeFileSync(join(output, 'browser', 'openife.config.json'), JSON.stringify(runtime, null, 2));
}

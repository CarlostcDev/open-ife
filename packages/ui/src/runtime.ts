import { InjectionToken } from '@angular/core';
import { z } from 'zod';

const config = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('demo'), apiUrl: z.string().min(1), websocketUrl: z.string().min(1) }),
  z.object({ mode: z.literal('preview'), routing: z.literal('hash') }),
  z.object({
    mode: z.literal('production'),
    apiUrl: z.url({ protocol: /^https$/ }),
    websocketUrl: z.url({ protocol: /^wss$/ }).optional(),
    oidc: z.object({
      authority: z.url({ protocol: /^https$/ }),
      clientId: z.string().min(1),
      scope: z.string().min(1),
      resource: z.url().optional(),
      cognitoDomain: z
        .url({ protocol: /^https$/ })
        .refine((value) => {
          const url = new URL(value);
          return url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
        })
        .optional(),
    }),
  }),
]);

export type RuntimeConfig = z.infer<typeof config>;
export type AppRole = 'passenger' | 'crew' | 'admin';
export const RUNTIME = new InjectionToken<RuntimeConfig>('OpenIFE runtime configuration');
export const APP_ROLE = new InjectionToken<AppRole>('OpenIFE application role');
export const PREVIEW_STORAGE_KEY = 'openife.pages.state.v1';

export async function loadRuntime(): Promise<RuntimeConfig> {
  const url = new URL('openife.config.json', document.baseURI);
  const cacheKey = 'openife.runtime:' + url.pathname;
  if (new URL(location.href).searchParams.has('code')) url.searchParams.set('ngsw-bypass', 'true');
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error();
    const settings = config.parse(await response.json());
    if (
      settings.mode === 'demo' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    ) {
      throw new Error();
    }
    localStorage.setItem(cacheKey, JSON.stringify(settings));
    return settings;
  } catch {
    if (!navigator.onLine) {
      const cached = config.safeParse(JSON.parse(localStorage.getItem(cacheKey) ?? 'null'));
      if (
        cached.success &&
        (cached.data.mode !== 'demo' ||
          ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
      )
        return cached.data;
    }
    throw new Error('Configuración de OpenIFE ausente o inválida (openife.config.json).');
  }
}

export function showBootstrapFailure(error: unknown): void {
  const heading = document.createElement('h1');
  heading.textContent = 'OpenIFE';
  const notice = document.createElement('p');
  notice.setAttribute('role', 'alert');
  notice.textContent = error instanceof Error ? error.message : 'Error al iniciar OpenIFE.';
  document.body.replaceChildren(heading, notice);
}

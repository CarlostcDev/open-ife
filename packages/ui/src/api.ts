import { Injectable, computed, inject, signal } from '@angular/core';
import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { Identity, identitySchema, sessionResponseSchema } from '../../contracts/src/index';
import { APP_ROLE, PREVIEW_STORAGE_KEY, RUNTIME } from './runtime';
import type { PreviewApi } from './preview-api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

@Injectable({ providedIn: 'root' })
export class OpenIfeApi {
  readonly config = inject(RUNTIME);
  readonly role = inject(APP_ROLE);
  readonly identity = signal<Identity | null>(null);
  readonly demo = computed(() => this.config.mode !== 'production');
  readonly preview = this.config.mode === 'preview';
  private previewApi?: Promise<PreviewApi>;
  private token?: string;
  private oidc?: UserManager;
  private roleMismatch = false;
  private readonly identityKey = 'openife.identity.' + this.role;

  async initialize(): Promise<void> {
    if (this.config.mode === 'preview') {
      await this.demoLogin(this.role === 'passenger' ? sessionStorage.getItem('openife.demo.seat') ?? '14A' : undefined);
      return;
    }
    if (!navigator.onLine) {
      const cached = identitySchema.safeParse(
        JSON.parse(sessionStorage.getItem(this.identityKey) ?? 'null'),
      );
      if (cached.success && cached.data.role === this.role) {
        this.identity.set(cached.data);
        window.addEventListener(
          'online',
          () => {
            void this.initialize().catch(() => this.clearSession());
          },
          { once: true },
        );
        return;
      }
    }
    if (this.config.mode === 'demo') {
      const sessionKey = 'openife.demo.session.' + this.role;
      const session = sessionStorage.getItem(sessionKey);
      if (session) {
        this.token = session;
        try {
          this.setIdentity((await this.get<{ identity: unknown }>('/session')).identity);
          return;
        } catch {
          this.token = undefined;
        }
      }
      if (!session && !navigator.onLine) return;
      await this.demoLogin(
        this.role === 'passenger'
          ? (sessionStorage.getItem('openife.demo.seat') ?? '14A')
          : undefined,
      );
      return;
    }
    const settings = this.config.oidc;
    const redirect = document.baseURI;
    const storagePrefix = 'openife.oidc.' + this.role + '.';
    this.oidc = new UserManager({
      authority: settings.authority,
      client_id: settings.clientId,
      scope: settings.scope,
      redirect_uri: redirect,
      response_type: 'code',
      resource: settings.resource,
      userStore: new WebStorageStateStore({
        store: sessionStorage,
        prefix: storagePrefix + 'user.',
      }),
      stateStore: new WebStorageStateStore({
        store: sessionStorage,
        prefix: storagePrefix + 'state.',
      }),
      automaticSilentRenew: false,
      monitorSession: false,
    });
    const callback = new URLSearchParams(location.search);
    if (callback.has('state') && (callback.has('code') || callback.has('error'))) {
      await this.oidc.signinRedirectCallback();
      history.replaceState(null, '', redirect);
    }
    const user = await this.oidc.getUser();
    if (user && !user.expired) {
      this.token = user.access_token;
      const { identity } = await this.get<{ identity: Identity }>('/session');
      if (identity.role !== this.role) {
        await this.clearSession();
        this.roleMismatch = true;
        throw new ApiError(403, 'ROLE_MISMATCH');
      }
      this.roleMismatch = false;
      this.setIdentity(identity);
    }
  }

  async signIn(): Promise<void> {
    const logout = this.cognitoLogoutUrl();
    if (logout && this.roleMismatch) {
      location.assign(logout.href);
      return;
    }
    await this.oidc?.signinRedirect();
  }

  async signOut(): Promise<void> {
    const logout = this.cognitoLogoutUrl();
    await this.clearSession();
    if (logout && navigator.onLine) location.assign(logout.href);
  }

  private async clearSession(): Promise<void> {
    this.identity.set(null);
    this.token = undefined;
    sessionStorage.removeItem(this.identityKey);
    sessionStorage.removeItem('openife.demo.session.' + this.role);
    await this.oidc?.removeUser();
  }

  private cognitoLogoutUrl(): URL | undefined {
    if (this.config.mode !== 'production' || !this.config.oidc.cognitoDomain) return undefined;
    const logout = new URL('/logout', this.config.oidc.cognitoDomain);
    logout.searchParams.set('client_id', this.config.oidc.clientId);
    logout.searchParams.set('logout_uri', document.baseURI);
    return logout;
  }

  async demoLogin(seat?: string): Promise<void> {
    if (this.config.mode === 'production') return;
    const session = sessionResponseSchema.parse(
      await this.request<unknown>('POST', '/session', { role: this.role, seat }, false),
    );
    if (!this.preview) {
      this.token = session.token;
      sessionStorage.setItem('openife.demo.session.' + this.role, session.token);
    }
    if (seat) sessionStorage.setItem('openife.demo.seat', seat);
    this.setIdentity(session.identity);
  }

  private setIdentity(value: unknown): void {
    const identity = identitySchema.parse(value);
    sessionStorage.setItem(this.identityKey, JSON.stringify(identity));
    this.identity.set(identity);
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }
  post<T>(path: string, value: unknown): Promise<T> {
    return this.request<T>('POST', path, value);
  }
  patch<T>(path: string, value: unknown): Promise<T> {
    return this.request<T>('PATCH', path, value);
  }
  put<T>(path: string, value: unknown): Promise<T> {
    return this.request<T>('PUT', path, value);
  }

  watchPreviewChanges(refresh: () => void, signal: AbortSignal): void {
    if (!this.preview) return;
    window.addEventListener('storage', (event) => {
      if (event.key === PREVIEW_STORAGE_KEY || event.key === null) refresh();
    }, { signal });
  }

  private async request<T>(
    method: string,
    path: string,
    value?: unknown,
    authenticated = true,
  ): Promise<T> {
    if (this.config.mode === 'preview') {
      this.previewApi ??= import('./preview-api').then(({ PreviewApi }) => new PreviewApi());
      const result = await (await this.previewApi).request(method, path, value, this.identity());
      return this.unwrap<T>(result.status, result.data);
    }
    const headers: Record<string, string> = { accept: 'application/json' };
    if (value !== undefined) headers['content-type'] = 'application/json';
    if (authenticated && this.oidc) {
      let user = await this.oidc.getUser();
      if (user?.expired && user.refresh_token) {
        try {
          user = await this.oidc.signinSilent();
        } catch {
          user = null;
        }
      }
      this.token = user && !user.expired ? user.access_token : undefined;
      if (!this.token) {
        this.identity.set(null);
        throw new ApiError(401, 'SESSION_EXPIRED');
      }
    }
    if (authenticated && this.token) headers['authorization'] = 'Bearer ' + this.token;
    const response = await fetch(this.config.apiUrl.replace(/\/$/, '') + path, {
      method,
      headers,
      body: value === undefined ? undefined : JSON.stringify(value),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    const data: unknown = await response.json().catch(() => null);
    if (authenticated && response.status === 401) this.identity.set(null);
    return this.unwrap<T>(response.status, data);
  }

  private unwrap<T>(status: number, data: unknown): T {
    if (status < 200 || status >= 300) {
      const code =
        data && typeof data === 'object' && 'code' in data && typeof data.code === 'string'
          ? data.code
          : 'API_ERROR';
      throw new ApiError(status, code);
    }
    return data as T;
  }
}

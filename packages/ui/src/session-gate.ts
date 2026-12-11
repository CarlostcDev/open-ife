import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, contentChild, inject, OnInit, signal, TemplateRef } from '@angular/core';
import { ApiError, OpenIfeApi } from './api';
import { Brand } from './brand';
import { IfeIcon } from './icon';
import { Theme } from './theme';

@Component({
  selector: 'ife-session',
  imports: [NgTemplateOutlet, Brand, IfeIcon],
  template: `
    @if (api.identity()) {
      <ng-container [ngTemplateOutlet]="content() ?? null" />
    } @else {
      <section class="session-box" aria-labelledby="access-heading">
        <h1 id="access-heading"><ife-brand /></h1>
        @if (loading()) { <p role="status">Conectando…</p> }
        @if (error()) { <p role="alert">{{ error() }}</p> }
        @if (!loading()) {
          @if (api.demo()) {
            <button type="button" (click)="connect()">Conectar a la demostración <ife-icon name="arrow-right" /></button>
          } @else {
            <button type="button" (click)="signIn()">Iniciar sesión / Sign in <ife-icon name="arrow-right" /></button>
          }
        }
      </section>
    }
  `,
  styleUrl: './session-gate.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGate implements OnInit {
  protected readonly content = contentChild(TemplateRef);
  protected readonly api = inject(OpenIfeApi);
  protected readonly error = signal('');
  protected readonly loading = signal(true);

  constructor() { inject(Theme); }

  ngOnInit(): void { void this.connect(); }

  protected async connect(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      await this.api.initialize();
    } catch (error) {
      this.error.set(error instanceof ApiError && error.status === 403 ? 'La cuenta carece de acceso a este panel. / Access denied.' : 'No se pudo iniciar la sesión. / Sign-in failed.');
    } finally { this.loading.set(false); }
  }

  protected async signIn(): Promise<void> {
    try { await this.api.signIn(); }
    catch { this.error.set('No se pudo conectar con el proveedor de identidad. / Identity provider unavailable.'); }
  }
}

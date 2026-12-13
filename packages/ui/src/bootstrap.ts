import { HashLocationStrategy, LocationStrategy } from '@angular/common';
import { ApplicationConfig, Type, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { APP_ROLE, AppRole, RUNTIME, loadRuntime, showBootstrapFailure } from './runtime';

export async function bootstrapOpenIfe(component: Type<unknown>, role: AppRole, appConfig?: ApplicationConfig): Promise<void> {
  try {
    const config = await loadRuntime();
    await bootstrapApplication(component, {
      providers: [
        { provide: RUNTIME, useValue: config },
        { provide: APP_ROLE, useValue: role },
        provideBrowserGlobalErrorListeners(),
        provideZonelessChangeDetection(),
        ...(appConfig?.providers ?? []),
        ...(config.mode === 'preview' ? [{ provide: LocationStrategy, useClass: HashLocationStrategy }] : []),
      ],
    });
  } catch (error) {
    showBootstrapFailure(error);
  }
}

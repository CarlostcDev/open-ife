import { ErrorHandler, Injectable, signal } from '@angular/core';

@Injectable()
export class AppErrorHandler implements ErrorHandler {
  readonly lastError = signal<string | null>(null);

  handleError(error: unknown): void {
    const message = error instanceof Error ? error.message : 'Se produjo un error inesperado';
    this.lastError.set(message);
    console.error(error);
  }
}

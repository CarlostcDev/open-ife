import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { OpenIfeApi } from '../../../../packages/ui/src/api';
import { App } from './app';

describe('App', () => {
  it('creates', async () => {
    const api = { identity: signal(null), demo: () => true, initialize: () => Promise.resolve() };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), { provide: OpenIfeApi, useValue: api }],
    }).compileComponents();
    const app = TestBed.createComponent(App);
    app.detectChanges();
    await app.whenStable();
    app.detectChanges();
    expect(app.nativeElement.textContent).toContain('Conectar a la demostración');
  });
});

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { z } from 'zod';
import { catalogItemSchema, flightDefinitionSchema, menuItemSchema, identifierSchema } from '../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../packages/ui/src/api';
import { IfeIcon } from '../../../../packages/ui/src/icon';

export type Resource = 'flights' | 'catalog' | 'menu';
interface Field {
  key: string;
  label: string;
  type: 'text' | 'number' | 'json' | 'boolean';
  optional?: boolean;
}

const definition = {
  flights: {
    title: 'Vuelos',
    icon: 'plane',
    schema: flightDefinitionSchema,
    fields: [
      ['flightNumber', 'Número de vuelo', 'text'], ['origin', 'Origen', 'text'],
      ['destination', 'Destino', 'text'], ['originCode', 'Código IATA de origen', 'text'],
      ['destinationCode', 'Código IATA de destino', 'text'], ['departure', 'Salida (HH:MM)', 'text'],
      ['arrival', 'Llegada (HH:MM)', 'text'], ['originCoordinates', 'Coordenadas de origen [longitud, latitud]', 'json'],
      ['icao24', 'Dirección ICAO24 del avión', 'text', true], ['callsign', 'Indicativo ICAO', 'text', true],
      ['destinationCoordinates', 'Coordenadas de destino [longitud, latitud]', 'json'],
      ['destinationGuide', 'Guía (name, summary, timeZone, highlights)', 'json'],
    ],
  },
  catalog: {
    title: 'Catálogo',
    icon: 'film',
    schema: catalogItemSchema,
    fields: [
      ['title', 'Título', 'text'], ['description', 'Descripción', 'text'],
      ['genre', 'Género', 'text'], ['durationMinutes', 'Duración en minutos', 'number'],
      ['year', 'Año', 'number'], ['creator', 'Autor o titular', 'text'],
      ['license', 'Licencia', 'text'], ['licenseUrl', 'URL de licencia', 'text'],
      ['sourceUrl', 'URL de la obra', 'text'], ['streamUrl', 'URL del vídeo o manifiesto HLS', 'text'],
      ['posterUrl', 'URL del cartel', 'text', true], ['subtitles', 'Subtítulos (language, label, url)', 'json', true],
    ],
  },
  menu: {
    title: 'Carta',
    icon: 'utensils',
    schema: menuItemSchema,
    fields: [
      ['name', 'Nombre', 'text'], ['description', 'Descripción', 'text'], ['price', 'Precio en euros', 'number'],
      ['category', 'Categoría', 'text'], ['available', 'Disponible', 'boolean'], ['icon', 'Símbolo', 'text', true],
    ],
  },
} as const;

const records = z.object({ items: z.array(z.looseObject({ id: identifierSchema })) });

@Component({
  selector: 'ife-fleet-editor',
  imports: [CurrencyPipe, FormsModule, IfeIcon],
  templateUrl: './fleet-editor.html',
  styleUrl: './fleet-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FleetEditor {
  readonly resource = input.required<Resource>();
  protected readonly records = signal<Record<string, unknown>[]>([]);
  protected readonly notice = signal('');
  protected readonly failure = signal('');
  protected readonly editing = signal(false);
  protected readonly existing = signal(false);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly identifier = signal('');
  protected readonly settings = computed(() => definition[this.resource()]);
  protected readonly fields = computed<Field[]>(() =>
    this.settings().fields.map(([key, label, type, optional]) => ({ key, label, type, optional })),
  );
  protected values: Record<string, string | boolean> = {};
  private readonly api = inject(OpenIfeApi);
  private readonly injector = inject(Injector);
  private readonly identifierField = viewChild<ElementRef<HTMLInputElement>>('identifierField');
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>('addButton');
  private activeButton?: HTMLButtonElement;
  private requested = 0;

  constructor() {
    effect(() => {
      this.editing.set(false);
      this.notice.set('');
      this.failure.set('');
      this.records.set([]);
      void this.load(this.resource());
    });
  }

  protected edit(record?: Record<string, unknown>, trigger?: HTMLButtonElement): void {
    this.identifier.set(String(record?.['id'] ?? ''));
    this.values = Object.fromEntries(this.fields().map((field) => {
      const current = record?.[field.key];
      return [field.key, field.type === 'boolean' ? Boolean(current ?? true) : field.type === 'json' && current ? JSON.stringify(current, null, 2) : String(current ?? '')];
    }));
    this.activeButton = trigger;
    this.editing.set(true);
    this.existing.set(Boolean(record));
    this.notice.set('');
    this.failure.set('');
    afterNextRender(() => this.identifierField()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeForm(): void {
    this.editing.set(false);
    this.failure.set('');
    afterNextRender(() => {
      if (this.activeButton?.isConnected) this.activeButton.focus();
      else this.addButton()?.nativeElement.focus();
      this.activeButton = undefined;
    }, { injector: this.injector });
  }

  protected label(record: Record<string, unknown>): string {
    return String(record['title'] ?? record['name'] ?? record['flightNumber'] ?? record['id']);
  }

  protected details(record: Record<string, unknown>): string {
    const values: string[] = [];
    if (this.resource() === 'flights') {
      const { ['originCode']: origin, ['destinationCode']: destination } = record;
      if (typeof origin === 'string' && typeof destination === 'string') values.push(origin + ' → ' + destination);
    } else {
      for (const key of this.resource() === 'catalog' ? ['genre', 'year'] : ['category']) {
        const value = record[key];
        if (typeof value === 'string' || typeof value === 'number') values.push(String(value));
      }
    }
    return values.join(' · ');
  }

  protected price(record: Record<string, unknown>): number | null {
    return typeof record['price'] === 'number' ? record['price'] : null;
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set('');
    const resource = this.resource();
    try {
      const id = identifierSchema.parse(this.identifier().trim());
      const payload: Record<string, unknown> = { id };
      for (const field of this.fields()) {
        const value = this.values[field.key];
        if (value === '' && field.optional) continue;
        if (field.type === 'json') {
          try { payload[field.key] = JSON.parse(String(value)) as unknown; }
          catch { throw new Error('JSON inválido en ' + field.label); }
        } else if (field.type === 'number') {
          payload[field.key] = value === '' ? undefined : Number(value);
        } else { payload[field.key] = value; }
      }
      const validated = definition[resource].schema.parse(payload);
      await this.api.put('/' + resource + '/' + encodeURIComponent(id), validated);
      if (this.resource() !== resource) return;
      this.closeForm();
      this.notice.set('Cambios guardados.');
      await this.load(resource);
    } catch (error) {
      this.failure.set(error instanceof z.ZodError
        ? 'Revisa ' + error.issues.map((issue) => issue.path.join('.')).join(', ') + '.'
        : error instanceof SyntaxError ? error.message : 'No se pudo guardar. ' + (error instanceof Error ? error.message : ''));
    } finally { this.busy.set(false); }
  }

  private async load(resource: Resource): Promise<void> {
    const sequence = ++this.requested;
    this.loading.set(true);
    try {
      const data = records.parse(await this.api.get<unknown>('/' + resource));
      if (sequence === this.requested) this.records.set(data.items);
    } catch {
      if (sequence === this.requested) this.failure.set('No se pudo leer el recurso.');
    } finally {
      if (sequence === this.requested) this.loading.set(false);
    }
  }
}

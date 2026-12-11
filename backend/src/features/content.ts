import {
  GetObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  catalogItemSchema,
  type CatalogItem,
  type FlightDefinition,
  type MenuItem,
} from '../../../packages/contracts/src/index.js';
import { HttpError } from '../errors.js';
import type { Store } from '../storage/store.js';

export interface Catalog {
  list(): Promise<readonly CatalogItem[]>;
  put(item: CatalogItem): Promise<void>;
}

export class LocalCatalog implements Catalog {
  constructor(private readonly store: Store) {}
  async list(): Promise<readonly CatalogItem[]> {
    return (await this.store.list<CatalogItem>('CONTENT', 'CATALOG#')).map((row) => row.value);
  }
  async put(item: CatalogItem): Promise<void> {
    await this.store.put({ pk: 'CONTENT', sk: 'CATALOG#' + item.id }, item);
  }
}

export class S3Catalog implements Catalog {
  private readonly client = new S3Client({});
  private cached?: { readonly expiresAt: number; readonly items: readonly CatalogItem[] };
  private pending?: Promise<readonly CatalogItem[]>;
  constructor(private readonly bucket: string) {}

  async list(): Promise<readonly CatalogItem[]> {
    if (this.cached && this.cached.expiresAt > Date.now()) return this.cached.items;
    if (this.pending) return this.pending;
    const pending = this.read()
      .then((items) => {
        if (this.pending === pending) this.cached = { items, expiresAt: Date.now() + 30000 };
        return items;
      })
      .finally(() => {
        if (this.pending === pending) this.pending = undefined;
      });
    this.pending = pending;
    return pending;
  }

  private async read(): Promise<readonly CatalogItem[]> {
    const items: CatalogItem[] = [];
    for await (const page of paginateListObjectsV2(
      { client: this.client, pageSize: 100 },
      {
        Bucket: this.bucket,
        Prefix: 'catalog/',
      },
    )) {
      const entries = (page.Contents ?? []).filter((item) =>
        item.Key?.match(/^catalog\/[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.json$/),
      );
      for (let offset = 0; offset < entries.length; offset += 8) {
        items.push(
          ...(await Promise.all(
            entries.slice(offset, offset + 8).map(async (item) => {
              if ((item.Size ?? 0) > 32768 || !item.Key)
                throw new HttpError(502, 'INVALID_CATALOG_RECORD');
              const record = await this.client.send(
                new GetObjectCommand({ Bucket: this.bucket, Key: item.Key }),
              );
              const content = await record.Body?.transformToString();
              let value: unknown;
              try {
                value = JSON.parse(content ?? 'null');
              } catch {
                throw new HttpError(502, 'INVALID_CATALOG_RECORD');
              }
              const parsed = catalogItemSchema.safeParse(value);
              if (!parsed.success || item.Key !== 'catalog/' + parsed.data.id + '.json')
                throw new HttpError(502, 'INVALID_CATALOG_RECORD');
              return parsed.data;
            }),
          )),
        );
      }
    }
    return items;
  }

  async put(item: CatalogItem): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: 'catalog/' + item.id + '.json',
        Body: JSON.stringify(item),
        ContentType: 'application/json',
        CacheControl: 'max-age=60',
      }),
    );
    this.cached = undefined;
    this.pending = undefined;
  }
}

export const demoFlightId = 'OI318';

const demoFlight: FlightDefinition = {
  flightNumber: 'OI 318',
  origin: 'Madrid',
  destination: 'Reikiavik',
  originCode: 'MAD',
  destinationCode: 'KEF',
  departure: '09:40',
  arrival: '13:12',
  originCoordinates: [-3.5676, 40.4983],
  destinationCoordinates: [-22.6056, 63.985],
  destinationGuide: {
    name: 'Reikiavik',
    summary: 'Capital costera de Islandia, entre el monte Esja y el Atlántico Norte.',
    timeZone: 'Atlantic/Reykjavik',
    highlights: [
      {
        name: 'Harpa',
        description: 'Sala de conciertos frente al puerto, conocida por su fachada de vidrio.',
      },
      { name: 'Hallgrímskirkja', description: 'Iglesia con mirador sobre el centro de Reikiavik.' },
      {
        name: 'Tjörnin',
        description: 'Lago urbano cercano al ayuntamiento y a la Galería Nacional de Islandia.',
      },
    ],
  },
};

const demoMenu: readonly MenuItem[] = [
  {
    id: 'bowl',
    name: 'Bowl mediterráneo',
    description: 'Cuscús, verduras asadas, feta y limón',
    price: 12,
    category: 'Comida',
    icon: '◒',
    available: true,
  },
  {
    id: 'sandwich',
    name: 'Focaccia de pesto',
    description: 'Mozzarella, tomate confitado y rúcula',
    price: 9,
    category: 'Comida',
    icon: '◐',
    available: true,
  },
  {
    id: 'sparkling',
    name: 'Agua con gas',
    description: '750 ml · fría',
    price: 3,
    category: 'Bebidas',
    icon: '◯',
    available: true,
  },
  {
    id: 'juice',
    name: 'Zumo de naranja',
    description: 'Prensado · 250 ml',
    price: 4,
    category: 'Bebidas',
    icon: '◉',
    available: true,
  },
  {
    id: 'chocolate',
    name: 'Chocolate oscuro',
    description: '72% cacao · sal marina',
    price: 4,
    category: 'Dulces',
    icon: '◇',
    available: true,
  },
];

const demoCatalog: readonly CatalogItem[] = [
  {
    id: 'big-buck-bunny',
    title: 'Big Buck Bunny',
    description: 'Un conejo tranquilo se enfrenta a tres roedores traviesos.',
    genre: 'Animación',
    durationMinutes: 10,
    year: 2008,
    creator: 'Blender Foundation',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    sourceUrl: 'https://peach.blender.org/about/',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  },
  {
    id: 'tears-of-steel',
    title: 'Tears of Steel',
    description: 'Un equipo de científicos intenta reparar el pasado para salvar Ámsterdam.',
    genre: 'Ciencia ficción',
    durationMinutes: 12,
    year: 2012,
    creator: 'Blender Institute',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    sourceUrl: 'https://mango.blender.org/about/',
    streamUrl:
      'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
  },
];

export async function initializeDemo(store: Store): Promise<void> {
  if (await store.get({ pk: 'SYSTEM', sk: 'DEMO_SEEDED' })) return;
  await store.put({ pk: 'FLEET', sk: 'FLIGHT#' + demoFlightId }, demoFlight, null);
  for (const item of demoMenu)
    await store.put({ pk: 'CONTENT', sk: 'MENU#' + item.id }, item, null);
  for (const item of demoCatalog)
    await store.put({ pk: 'CONTENT', sk: 'CATALOG#' + item.id }, item, null);
  await store.put({ pk: 'SYSTEM', sk: 'DEMO_SEEDED' }, true, null);
}

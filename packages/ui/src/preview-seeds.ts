import type { CatalogItem, FlightRecord, Identity, MenuItem } from '../../contracts/src/index';

export const previewFlightId = 'OI318';

export function previewIdentity(role: Identity['role'], inputSeat?: string): Identity {
  const seat = role === 'passenger' ? (inputSeat ?? '14A') : undefined;
  const displayName = seat === '14A' ? 'Ana' : seat === '14B' ? 'Bruno' : undefined;
  return {
    subject: seat ? 'demo-seat-' + seat : 'demo-' + role,
    role,
    flightId: previewFlightId,
    seat,
    displayName,
  };
}

export const previewFlight: FlightRecord = {
  id: previewFlightId,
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

export const previewMenu: readonly MenuItem[] = [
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
    description: '72 % cacao · sal marina',
    price: 4,
    category: 'Dulces',
    icon: '◇',
    available: true,
  },
];

export const previewCatalog: readonly CatalogItem[] = [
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

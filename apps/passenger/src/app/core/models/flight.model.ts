export type CabinTab = 'home' | 'discover' | 'map' | 'orders' | 'messages';

export interface FlightState {
  readonly flightNumber: string;
  readonly origin: string;
  readonly destination: string;
  readonly originCode: string;
  readonly destinationCode: string;
  readonly departure: string;
  readonly arrival: string;
  readonly progress: number;
  readonly altitude: number;
  readonly speed: number;
  readonly outsideTemperature: number;
  readonly eta: string;
  readonly coordinates: readonly [number, number];
}

export interface MediaItem {
  readonly id: string;
  readonly title: string;
  readonly eyebrow: string;
  readonly duration: string;
  readonly genre: string;
  readonly description: string;
  readonly accent: string;
}

export interface MenuItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly price: number;
  readonly category: 'Comida' | 'Bebidas' | 'Dulces';
  readonly icon: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly author: 'user' | 'assistant';
  readonly text: string;
  readonly sentAt: string;
}

export interface QueueEntry<T> {
  readonly id: string;
  readonly type: 'order' | 'assistance' | 'message';
  readonly payload: T;
  readonly createdAt: string;
}

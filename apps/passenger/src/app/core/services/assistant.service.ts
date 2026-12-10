import { Injectable } from '@angular/core';
import { FlightStore } from './flight-store.service';

export interface AssistantReply { readonly text: string; readonly source: 'live' | 'demo'; }

@Injectable({ providedIn: 'root' })
export class AssistantService {
  constructor(private readonly flightStore: FlightStore) {}

  async ask(question: string): Promise<AssistantReply> {
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, flight: this.flightStore.flight() }),
      });
      if (!response.ok) throw new Error('assistant unavailable');
      const payload = (await response.json()) as { answer?: string };
      if (!payload.answer) throw new Error('empty assistant response');
      return { text: payload.answer, source: 'live' };
    } catch {
      return { text: this.fallback(question), source: 'demo' };
    }
  }

  private fallback(question: string): string {
    const normalized = question.toLocaleLowerCase('es');
    const flight = this.flightStore.flight();
    if (normalized.includes('lleg') || normalized.includes('hora')) return `Aterrizaremos en ${flight.destination} a las ${flight.arrival}. Quedan ${flight.eta}.`;
    if (normalized.includes('clima') || normalized.includes('tiempo')) return 'En Reikiavik se prevén 7 °C, nubes fragmentadas y viento suave del oeste.';
    if (normalized.includes('comida') || normalized.includes('beber')) return 'Puedes pedir el bowl mediterráneo, focaccia, bebidas y dulces desde la carta.';
    return `Estamos a ${flight.altitude.toLocaleString('es-ES')} m y viajamos a ${flight.speed} km/h. Puedo ayudarte con el destino, el vuelo y el servicio a bordo.`;
  }
}

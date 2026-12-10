import { Injectable, computed, signal } from '@angular/core';
import { FlightState } from '../models/flight.model';

const initialFlight: FlightState = {
  flightNumber: 'OI 318', origin: 'Madrid', destination: 'Reikiavik', originCode: 'MAD', destinationCode: 'KEF',
  departure: '09:40', arrival: '13:12', progress: 62, altitude: 11_278, speed: 846, outsideTemperature: -54,
  eta: '01:32', coordinates: [-15.4, 58.7],
};

@Injectable({ providedIn: 'root' })
export class FlightStore {
  readonly flight = signal<FlightState>(initialFlight);
  readonly routeLabel = computed(() => `${this.flight().originCode} → ${this.flight().destinationCode}`);
  readonly progressLabel = computed(() => `${this.flight().progress}%`);

  simulate(): void {
    this.flight.update((state) => ({
      ...state,
      progress: Math.min(state.progress + 1, 99),
      altitude: state.altitude + Math.round((Math.random() - 0.5) * 18),
      speed: state.speed + Math.round((Math.random() - 0.5) * 6),
      coordinates: [Number((state.coordinates[0] + 0.12).toFixed(2)), Number((state.coordinates[1] + 0.03).toFixed(2))],
    }));
  }
}

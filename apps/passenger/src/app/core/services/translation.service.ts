import { Injectable, signal } from '@angular/core';

type Locale = 'ES' | 'EN' | 'FR' | 'IS';
type TranslationKey = 'home' | 'discover' | 'map' | 'orders' | 'messages';

const dictionary: Record<Locale, Record<TranslationKey, string>> = {
  ES: { home: 'Inicio', discover: 'Explorar', map: 'Vuelo', orders: 'Carta', messages: 'Conectar' },
  EN: { home: 'Home', discover: 'Discover', map: 'Flight', orders: 'Menu', messages: 'Connect' },
  FR: { home: 'Accueil', discover: 'Découvrir', map: 'Vol', orders: 'Menu', messages: 'Connexion' },
  IS: { home: 'Heim', discover: 'Uppgötva', map: 'Flug', orders: 'Matseðill', messages: 'Tengjast' },
};

@Injectable({ providedIn: 'root' })
export class TranslationService {
  readonly locale = signal<Locale>('ES');

  setLocale(value: string): void {
    if (value in dictionary) this.locale.set(value as Locale);
  }

  text(key: TranslationKey): string { return dictionary[this.locale()][key]; }
}

import { MediaItem, MenuItem } from '../models/flight.model';

export const mediaCatalog: readonly MediaItem[] = [
  { id: 'orbit', title: 'Orbit of Silence', eyebrow: 'Cine libre · 2024', duration: '1h 42m', genre: 'Drama espacial', description: 'Una cartógrafa escucha señales imposibles desde la frontera de la atmósfera.', accent: '#ca6f4b' },
  { id: 'terra', title: 'Terra Incognita', eyebrow: 'Cine libre · 2023', duration: '1h 18m', genre: 'Documental', description: 'El mundo visto por quienes trazan rutas donde no hay carreteras.', accent: '#3d9c98' },
  { id: 'after', title: 'After the Rain', eyebrow: 'Cine libre · 2022', duration: '1h 31m', genre: 'Romance', description: 'Dos extraños comparten una noche en una ciudad a punto de despertar.', accent: '#6d5ea4' },
  { id: 'motion', title: 'The Motion', eyebrow: 'Cine libre · 2024', duration: '56m', genre: 'Animación', description: 'Un viaje de luz, sonido y pequeños gestos hacia el futuro.', accent: '#b69137' },
];

export const menuItems: readonly MenuItem[] = [
  { id: 'bowl', name: 'Bowl mediterráneo', description: 'Cuscús, verduras asadas, feta y limón', price: 12, category: 'Comida', icon: '◒' },
  { id: 'sandwich', name: 'Focaccia de pesto', description: 'Mozzarella, tomate confitado y rúcula', price: 9, category: 'Comida', icon: '◐' },
  { id: 'sparkling', name: 'Agua con gas', description: '750 ml · fría', price: 3, category: 'Bebidas', icon: '◯' },
  { id: 'juice', name: 'Zumo de naranja', description: 'Prensado · 250 ml', price: 4, category: 'Bebidas', icon: '◉' },
  { id: 'chocolate', name: 'Chocolate oscuro', description: '72% cacao · sal marina', price: 4, category: 'Dulces', icon: '◇' },
];

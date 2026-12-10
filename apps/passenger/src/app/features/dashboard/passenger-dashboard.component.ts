import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, ViewChild, ViewEncapsulation, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MediaItem, MenuItem, CabinTab } from '../../core/models/flight.model';
import { mediaCatalog, menuItems } from '../../core/data/demo.data';
import { FlightStore } from '../../core/services/flight-store.service';
import { LocalQueueService } from '../../core/services/local-queue.service';
import { StreamingService } from '../../core/services/streaming.service';
import { TranslationService } from '../../core/services/translation.service';
import { AssistantPanelComponent } from '../assistant/assistant-panel.component';
import { FlightMapComponent } from '../map/flight-map.component';

interface CartLine { readonly item: MenuItem; readonly quantity: number; }

@Component({
  selector: 'ife-passenger-dashboard',
  imports: [FormsModule, AssistantPanelComponent, FlightMapComponent],
  templateUrl: './passenger-dashboard.component.html',
  styleUrl: './passenger-dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class PassengerDashboardComponent implements OnInit, OnDestroy {
  @ViewChild('videoPlayer') set videoPlayer(value: ElementRef<HTMLVideoElement> | undefined) {
    this.releaseStream?.();
    this.releaseStream = value ? this.streaming.attach(value.nativeElement, 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8') : undefined;
  }

  protected readonly activeTab = signal<CabinTab>('home');
  protected readonly navItems: readonly CabinTab[] = ['home', 'discover', 'map', 'orders', 'messages'];
  protected readonly showSettings = signal(false);
  protected readonly showCart = signal(false);
  protected readonly showCrew = signal(false);
  protected readonly selectedMedia = signal<MediaItem | null>(null);
  protected readonly cart = signal<readonly CartLine[]>([]);
  protected readonly cartCount = computed(() => this.cart().reduce((total, line) => total + line.quantity, 0));
  protected readonly cartTotal = computed(() => this.cart().reduce((total, line) => total + line.item.price * line.quantity, 0));
  protected readonly isOnline = signal(navigator.onLine);
  protected readonly toast = signal<string | null>(null);
  protected readonly language = signal('ES');
  protected readonly brightness = signal(78);
  protected readonly volume = signal(64);
  protected readonly captions = signal(false);
  protected readonly mediaCatalog = mediaCatalog;
  protected readonly menuItems = menuItems;
  protected readonly categories = ['Todos', 'Comida', 'Bebidas', 'Dulces'] as const;
  protected readonly category = signal<(typeof this.categories)[number]>('Todos');
  private simulation?: ReturnType<typeof setInterval>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private releaseStream?: () => void;

  constructor(
    protected readonly flightStore: FlightStore,
    protected readonly queue: LocalQueueService,
    private readonly streaming: StreamingService,
    private readonly translation: TranslationService,
  ) {}

  ngOnInit(): void {
    this.simulation = setInterval(() => this.flightStore.simulate(), 5000);
    window.addEventListener('online', this.handleNetwork);
    window.addEventListener('offline', this.handleNetwork);
  }

  ngOnDestroy(): void {
    if (this.simulation) clearInterval(this.simulation);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.releaseStream?.();
    window.removeEventListener('online', this.handleNetwork);
    window.removeEventListener('offline', this.handleNetwork);
  }

  protected setTab(tab: CabinTab): void { this.activeTab.set(tab); this.showCart.set(false); }
  protected openMedia(media: MediaItem): void { this.selectedMedia.set(media); }
  protected closeMedia(): void { this.selectedMedia.set(null); }
  protected filteredMenu(): readonly MenuItem[] { return this.category() === 'Todos' ? menuItems : menuItems.filter((item) => item.category === this.category()); }
  protected addToCart(item: MenuItem): void {
    this.cart.update((lines) => {
      const line = lines.find((entry) => entry.item.id === item.id);
      return line ? lines.map((entry) => entry.item.id === item.id ? { ...entry, quantity: entry.quantity + 1 } : entry) : [...lines, { item, quantity: 1 }];
    });
    this.notify(`${item.name} añadido al pedido`);
  }
  protected adjust(line: CartLine, change: number): void {
    this.cart.update((lines) => lines.flatMap((entry) => entry.item.id !== line.item.id ? [entry] : entry.quantity + change > 0 ? [{ ...entry, quantity: entry.quantity + change }] : []));
  }
  protected sendOrder(): void {
    if (!this.cartCount()) return;
    this.queue.enqueue('order', { lines: this.cart(), total: this.cartTotal(), seat: '14A' });
    this.cart.set([]);
    this.showCart.set(false);
    this.notify('Pedido enviado a la tripulación');
  }
  protected requestCrew(): void {
    this.queue.enqueue('assistance', { seat: '14A', kind: 'general' });
    this.showCrew.set(false);
    this.notify('Tripulación avisada para el asiento 14A');
  }
  protected simulate(): void { this.flightStore.simulate(); this.notify('Telemetría actualizada'); }
  protected toggleCaptions(): void { this.captions.update((value) => !value); }
  protected setLanguage(language: string): void { this.language.set(language); this.translation.setLocale(language); this.notify(`Idioma ${language} seleccionado`); }
  protected setLanguageFromEvent(event: Event): void { if (event.target instanceof HTMLSelectElement) this.setLanguage(event.target.value); }
  protected setBrightness(event: Event): void { if (event.target instanceof HTMLInputElement) this.brightness.set(Number(event.target.value)); }
  protected setVolume(event: Event): void { if (event.target instanceof HTMLInputElement) this.volume.set(Number(event.target.value)); }
  protected syncNow(): void { this.queue.clear(); this.notify('Cola local sincronizada'); }
  protected navLabel(tab: CabinTab): string { return this.translation.text(tab); }

  private readonly handleNetwork = (): void => { this.isOnline.set(navigator.onLine); this.notify(navigator.onLine ? 'Conexión Starlink recuperada' : 'Modo resiliente sin conexión'); };
  private notify(message: string): void { this.toast.set(message); if (this.toastTimer) clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toast.set(null), 3400); }
}

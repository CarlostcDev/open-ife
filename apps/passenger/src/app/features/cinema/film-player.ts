import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import type Hls from 'hls.js';
import { CatalogItem } from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { Preferences } from '../../core/services/preferences';

@Component({
  selector: 'ife-film-player',
  templateUrl: './film-player.html',
  styleUrl: './film-player.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilmPlayer {
  readonly film = input.required<CatalogItem>();
  protected readonly prefs = inject(Preferences);
  protected readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly api = inject(OpenIfeApi);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly destroy = inject(DestroyRef);
  private hls?: Hls;
  private started = false;
  private complete = false;
  private generation = 0;

  constructor() {
    afterNextRender(() => { void this.load(); });
    effect(() => {
      const current = this.prefs.value();
      const video = this.video().nativeElement;
      video.volume = current.volume / 100;
      this.applyCaptions();
    });
    this.destroy.onDestroy(() => {
      this.generation++;
      this.hls?.destroy();
    });
  }

  protected async load(): Promise<void> {
    const sequence = ++this.generation;
    const element = this.video().nativeElement;
    const url = new URL(this.film().streamUrl, location.origin);
    this.hls?.destroy();
    this.hls = undefined;
    this.started = false;
    this.status.set('loading');
    if (!url.pathname.endsWith('.m3u8') || element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = url.href;
      element.load();
      return;
    }
    try {
      const { default: Engine, Events } = await import('hls.js');
      if (sequence !== this.generation || this.destroy.destroyed) return;
      if (!Engine.isSupported()) throw new Error('Unsupported codec');
      const engine = new Engine({ lowLatencyMode: false, maxBufferLength: 35, backBufferLength: 35 });
      this.hls = engine;
      engine.on(Events.SUBTITLE_TRACKS_UPDATED, () => this.applyCaptions());
      engine.on(Events.ERROR, (_, event) => {
        if (event.fatal) {
          engine.stopLoad();
          this.status.set('error');
        }
      });
      engine.attachMedia(element);
      engine.loadSource(url.href);
    } catch { if (!this.destroy.destroyed) this.status.set('error'); }
  }

  protected restore(): void {
    const player = this.video().nativeElement;
    const saved = Number(localStorage.getItem(this.key()) ?? 0);
    if (!this.started && Number.isFinite(saved) && saved > 0 && saved < player.duration - 5) player.currentTime = saved;
    this.started = true;
    this.status.set('ready');
    this.applyCaptions();
  }

  protected save(): void {
    const player = this.video().nativeElement;
    if (this.started && !this.complete && !player.ended && player.currentTime > 2) {
      localStorage.setItem(this.key(), String(Math.floor(player.currentTime)));
    }
  }

  protected ended(): void { this.complete = true; localStorage.removeItem(this.key()); }

  protected applyCaptions(): void {
    const video = this.video().nativeElement;
    const prefs = this.prefs.value();
    const language = prefs.language.toLowerCase();
    const hls = this.hls;
    if (hls?.subtitleTracks.length) {
      const preferred = hls.subtitleTracks.findIndex((track) => track.lang?.toLowerCase().startsWith(language));
      hls.subtitleDisplay = prefs.captions;
      hls.subtitleTrack = prefs.captions ? Math.max(preferred, 0) : -1;
      return;
    }
    const tracks = Array.from(video.textTracks);
    const preferred = tracks.find((track) => track.language.toLowerCase().startsWith(language)) ?? tracks[0];
    for (const track of tracks) track.mode = prefs.captions && track === preferred ? 'showing' : 'disabled';
  }

  private key(): string { return 'openife.watch:' + this.api.identity()?.subject + ':' + this.film().id; }
}

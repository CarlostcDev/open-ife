import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CatalogItem } from '../../../../../../packages/contracts/src/index';
import { Dialog } from '../../../../../../packages/ui/src/dialog';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { FilmPlayer } from './film-player';
import { openFilmArtwork } from './open-film-artwork';

@Component({
  selector: 'ife-cinema',
  imports: [Dialog, FilmPlayer, IfeIcon],
  templateUrl: './cinema.component.html',
  styleUrl: './cinema.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CinemaComponent {
  protected readonly prefs = inject(Preferences);
  protected readonly data = inject(CabinData);
  protected readonly api = inject(OpenIfeApi);
  protected readonly selected = signal<CatalogItem | null>(null);
  protected readonly filter = signal('');
  protected readonly films = computed(() => {
    const query = this.filter().trim().toLocaleLowerCase();
    return this.data.catalog().filter((film) => [film.title, film.genre, film.creator].some((value) => value.toLocaleLowerCase().includes(query)));
  });

  protected position(film: CatalogItem): number {
    return Number(localStorage.getItem('openife.watch:' + this.api.identity()?.subject + ':' + film.id) ?? 0);
  }

  protected localArtwork(film: CatalogItem) {
    const artwork = openFilmArtwork[film.id];
    return !film.posterUrl && artwork?.title === film.title ? artwork : undefined;
  }
}

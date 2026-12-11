import type { RasterLayerSpecification, RasterSourceSpecification } from 'maplibre-gl';

type MapLibre = typeof import('maplibre-gl');

const protocol = 'openife-earth';
export const earthSource: RasterSourceSpecification = {
  type: 'raster',
  tiles: [`${protocol}://{z}/{x}/{y}`],
  tileSize: 256,
  minzoom: 0,
  maxzoom: 3,
};

export const earthLayer: RasterLayerSpecification = {
  id: 'earth-texture',
  type: 'raster',
  source: 'earth',
  paint: {
    'raster-brightness-max': 0.78,
    'raster-saturation': -0.22,
    'raster-contrast': 0.06,
    'raster-fade-duration': 0,
  },
};

let consumers = 0;
let image: Promise<ImageBitmap> | undefined;
let controller: AbortController | undefined;

export function useAtlas(lib: MapLibre): { ready: Promise<ImageBitmap>; release: () => void } {
  if (!image) {
    controller = new AbortController();
    const url = new URL('cartography/blue-marble-web-mercator.jpg', document.baseURI);
    image = fetch(url, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Imagery unavailable');
      return createImageBitmap(await response.blob());
    });
    const atlas = image;
    lib.addProtocol(protocol, async (request, requestController) => {
      const tile = /^openife-earth:\/\/(\d)\/(\d+)\/(\d+)$/.exec(request.url);
      if (!tile) throw new Error('Invalid map tile');
      const [zoom, x, y] = tile.slice(1).map(Number);
      const tiles = 2 ** zoom;
      if (zoom > 3 || x >= tiles || y >= tiles) throw new Error('Invalid map tile');
      const source = await atlas;
      requestController.signal.throwIfAborted();
      const span = source.width / tiles;
      const data = await createImageBitmap(source, span * x, span * y, span, span, {
        resizeWidth: 256, resizeHeight: 256, resizeQuality: 'high',
      });
      if (requestController.signal.aborted) {
        data.close();
        requestController.signal.throwIfAborted();
      }
      return { data };
    });
  }
  consumers++;
  return {
    ready: image,
    release: () => {
      if (--consumers > 0) return;
      lib.removeProtocol(protocol);
      controller?.abort();
      void image?.then((atlas) => atlas.close(), () => undefined);
      image = undefined;
      controller = undefined;
    },
  };
}

import { Injectable } from '@angular/core';
import Hls from 'hls.js';

@Injectable({ providedIn: 'root' })
export class StreamingService {
  attach(video: HTMLVideoElement, source: string): () => void {
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = source;
      return () => { video.removeAttribute('src'); video.load(); };
    }
    if (!Hls.isSupported()) return () => undefined;
    const player = new Hls({ enableWorker: true, lowLatencyMode: true });
    player.loadSource(source);
    player.attachMedia(video);
    return () => player.destroy();
  }
}

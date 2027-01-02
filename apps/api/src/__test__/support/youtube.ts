import {
  YoutubeSource,
  type YoutubeVideoInfo,
} from '@src/core/port/youtube-source.js';
import fs from 'fs';

export const SHORT_MP3_BYTES = fs.readFileSync('./test/fixtures/short.mp3');

export interface FakeVideo {
  info?: Partial<YoutubeVideoInfo>;
  /** Thrown by `fetchInfo`. */
  infoError?: Error;
  /** The MP3 bytes `openMp3` yields, in chunks of 4 KB. */
  bytes?: Buffer;
  /** Thrown by `openMp3` after its bytes. */
  mp3Error?: Error;
  /** `openMp3` waits for `release(videoId)` (or an abort) before its first byte. */
  hold?: boolean;
}

/**
 * The tests' YouTube: scripted per video id, `short.mp3` by default. Records every call, so a test
 * can prove YouTube was never reached (IMP-06).
 */
export class FakeYoutubeSource extends YoutubeSource {
  readonly calls: { method: 'fetchInfo' | 'openMp3'; videoId: string }[] = [];
  private videos = new Map<string, FakeVideo>();
  private gates = new Map<string, () => void>();

  script(videoId: string, video: FakeVideo): void {
    this.videos.set(videoId, video);
  }

  /** Lets a held `openMp3` go on. */
  release(videoId: string): void {
    this.gates.get(videoId)?.();
  }

  /** Whether a held `openMp3` of this video is waiting. */
  isHeld(videoId: string): boolean {
    return this.gates.has(videoId);
  }

  reset(): void {
    for (const open of this.gates.values()) {
      open();
    }
    this.calls.length = 0;
    this.videos.clear();
    this.gates.clear();
  }

  async fetchInfo(
    videoId: string,
    signal: AbortSignal,
  ): Promise<YoutubeVideoInfo> {
    this.calls.push({ method: 'fetchInfo', videoId });
    signal.throwIfAborted();
    const video = this.videos.get(videoId) ?? {};
    if (video.infoError) {
      throw video.infoError;
    }
    return {
      title: 'Me at the zoo',
      channel: 'jawed',
      durationSeconds: 1,
      isLive: false,
      unavailable: false,
      ...video.info,
    };
  }

  async *openMp3(
    videoId: string,
    signal: AbortSignal,
  ): AsyncIterable<Uint8Array> {
    this.calls.push({ method: 'openMp3', videoId });
    const video = this.videos.get(videoId) ?? {};
    if (video.hold) {
      await new Promise<void>((resolve, reject) => {
        this.gates.set(videoId, () => {
          this.gates.delete(videoId);
          resolve();
        });
        signal.addEventListener('abort', () => reject(signal.reason as Error), {
          once: true,
        });
      });
    }
    const bytes = video.bytes ?? SHORT_MP3_BYTES;
    for (let at = 0; at < bytes.length; at += 4096) {
      signal.throwIfAborted();
      yield bytes.subarray(at, at + 4096);
    }
    if (video.mp3Error) {
      throw video.mp3Error;
    }
  }
}

/** What YouTube says about a video before its audio is downloaded. */
export interface YoutubeVideoInfo {
  /** As YouTube sent them: checked by `TrackEntity.videoText`. */
  title: unknown;
  channel: unknown;
  /** Seconds; null when YouTube does not say (a live stream). */
  durationSeconds: number | null;
  /** A live stream, upcoming or just ended: not a video to import. */
  isLive: boolean;
  /** Private, members-only or otherwise not public. */
  unavailable: boolean;
}

/**
 * Everything the core needs from YouTube. Takes a checked video id, never a URL (N3). Failures
 * are `YoutubeVideoUnavailableException` (the video) or `YoutubeSourceException` (anything else).
 */
export abstract class YoutubeSource {
  abstract fetchInfo(
    videoId: string,
    signal: AbortSignal,
  ): Promise<YoutubeVideoInfo>;

  /** The video's audio as MP3 bytes. Stops, and releases what it holds, when `signal` aborts. */
  abstract openMp3(
    videoId: string,
    signal: AbortSignal,
  ): AsyncIterable<Uint8Array>;
}

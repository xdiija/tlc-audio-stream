import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import {
  YoutubeSource,
  type YoutubeVideoInfo,
} from '@src/core/port/youtube-source.js';

/** Stand-in until the yt-dlp source exists: every import ends `failed` with `source_error`. */
export class UnconfiguredYoutubeSource extends YoutubeSource {
  fetchInfo(): Promise<YoutubeVideoInfo> {
    return Promise.reject(
      new YoutubeSourceException('No YouTube source is configured.'),
    );
  }

  // oxlint-disable-next-line require-yield
  async *openMp3(): AsyncIterable<Uint8Array> {
    throw new YoutubeSourceException('No YouTube source is configured.');
  }
}

import { DomainException } from '@src/core/exception/domain.exception.js';

/** YouTube, yt-dlp or ffmpeg failed for a reason that is not the video's (STAT-05). */
export class YoutubeSourceException extends DomainException {
  constructor(detail = 'The YouTube source failed.') {
    super(detail);
  }
}

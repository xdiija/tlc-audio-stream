import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import { YoutubeVideoUnavailableException } from '@src/core/exception/youtube-video-unavailable.exception.js';

/**
 * YouTube limiting or blocking this server: a failure of the source, not of the video. Checked
 * first, because "This content isn't available, try again later" also reads as "not available".
 */
const SOURCE_BLOCKED = [
  'try again later',
  'your ip is likely being blocked',
  'captcha',
];

/** YouTube's reasons for a video that cannot be imported (spec External behavior). */
const VIDEO_UNAVAILABLE = [
  'video unavailable',
  'this video is unavailable',
  'private video',
  'confirm your age',
  'available in your country',
  'has been removed',
  'live stream recording is not available',
  'this live event',
  'premieres in',
];

/**
 * Tells a video that cannot be imported (`unavailable`) from any other failure (`source_error`),
 * by the text of yt-dlp's last `ERROR:` line. Unknown text is a source error, never a wrong
 * `unavailable`.
 */
export function classifyYtDlpError(
  stderr: string,
): YoutubeVideoUnavailableException | YoutubeSourceException {
  const errorLine =
    stderr
      .split('\n')
      .filter((line) => line.startsWith('ERROR:'))
      .at(-1) ?? '';
  const text = errorLine.toLowerCase();
  const detail = errorLine || 'yt-dlp failed without an error message.';
  if (SOURCE_BLOCKED.some((pattern) => text.includes(pattern))) {
    return new YoutubeSourceException(detail);
  }
  if (VIDEO_UNAVAILABLE.some((pattern) => text.includes(pattern))) {
    return new YoutubeVideoUnavailableException(detail);
  }
  return new YoutubeSourceException(detail);
}

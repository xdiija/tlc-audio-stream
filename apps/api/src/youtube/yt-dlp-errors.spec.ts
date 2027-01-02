import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import { YoutubeVideoUnavailableException } from '@src/core/exception/youtube-video-unavailable.exception.js';
import { classifyYtDlpError } from '@src/youtube/yt-dlp-errors.js';

/** yt-dlp's stderr as the spike saw it (2026-12-31), with the JS-runtime warning before it. */
const stderr = (error: string) =>
  `WARNING: [youtube] No supported JavaScript runtime could be found.\n${error}\n`;

describe('classifyYtDlpError', () => {
  it.each([
    [
      'a removed video',
      'ERROR: [youtube] aaaaaaaaaaa: This video is unavailable',
    ],
    [
      'a live recording that is not available',
      'ERROR: [youtube] jfKfPfyJRdk: This live stream recording is not available.',
    ],
    [
      'an age-restricted video',
      'ERROR: [youtube] 07FYdnEawAQ: Sign in to confirm your age. This video may be inappropriate for some users. Use --cookies-from-browser or --cookies for the authentication.',
    ],
    [
      'a private video',
      "ERROR: [youtube] xxxxxxxxxxx: Private video. Sign in if you've been granted access to this video.",
    ],
    [
      'a region-blocked video',
      'ERROR: [youtube] xxxxxxxxxxx: The uploader has not made this video available in your country',
    ],
    [
      'an upcoming premiere',
      'ERROR: [youtube] xxxxxxxxxxx: Premieres in 2 hours',
    ],
  ])('STAT-03 reads %s as unavailable', (_name, line) => {
    const error = classifyYtDlpError(stderr(line));

    expect(error).toBeInstanceOf(YoutubeVideoUnavailableException);
    expect(error.message).toBe(line);
  });

  it.each([
    [
      'the rate limit',
      "ERROR: [youtube] jNQXAC9IVRw: This content isn't available, try again later. The current session has been rate-limited by YouTube for up to an hour.",
    ],
    [
      'an IP block',
      'ERROR: [youtube] jNQXAC9IVRw: All player responses are invalid. Your IP is likely being blocked by Youtube',
    ],
    [
      'a captcha',
      'ERROR: [youtube] jNQXAC9IVRw: Sign in. YouTube is requiring a captcha challenge before playback',
    ],
    [
      'a network failure',
      'ERROR: [youtube] jNQXAC9IVRw: Unable to download webpage: <urlopen error [Errno -3] Temporary failure in name resolution>',
    ],
    ['an unknown message', 'ERROR: something nobody has seen before'],
  ])(
    'STAT-03 STAT-05 reads %s as a source error, never as unavailable',
    (_name, line) => {
      expect(classifyYtDlpError(stderr(line))).toBeInstanceOf(
        YoutubeSourceException,
      );
    },
  );

  it('STAT-05 reads a failure with no ERROR line as a source error', () => {
    const error = classifyYtDlpError(
      'Traceback (most recent call last):\n  boom',
    );

    expect(error).toBeInstanceOf(YoutubeSourceException);
    expect(error.message).toBe('yt-dlp failed without an error message.');
  });
});

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import { YoutubeVideoUnavailableException } from '@src/core/exception/youtube-video-unavailable.exception.js';
import { YtDlpYoutubeSource } from '@src/youtube/yt-dlp-youtube.source.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BIN = path.resolve('test/fixtures/bin');
const SHORT_MP3 = path.resolve('test/fixtures/short.mp3');
const VIDEO = 'jNQXAC9IVRw';
const FAKE_ENV = [
  'FAKE_YT_DLP',
  'FAKE_FFMPEG',
  'FAKE_AUDIO',
  'FAKE_ARGS_FILE',
  'FAKE_TITLE',
  'FAKE_LIVE_STATUS',
  'FAKE_AVAILABILITY',
];

function source(paths: Record<string, string> = {}) {
  return new YtDlpYoutubeSource(
    new ConfigService({
      YT_DLP_PATH: path.join(BIN, 'fake-yt-dlp.mjs'),
      FFMPEG_PATH: path.join(BIN, 'fake-ffmpeg.mjs'),
      ...paths,
    }),
  );
}

async function collect(bytes: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of bytes) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('YtDlpYoutubeSource', () => {
  let argsFile: string;

  beforeEach(() => {
    argsFile = path.join(
      os.tmpdir(),
      `fake-yt-dlp-${process.pid}-${Date.now()}.json`,
    );
    process.env.FAKE_ARGS_FILE = argsFile;
    process.env.FAKE_AUDIO = SHORT_MP3;
  });

  afterEach(() => {
    for (const name of FAKE_ENV) {
      delete process.env[name];
    }
    fs.rmSync(argsFile, { force: true });
    vi.restoreAllMocks();
  });

  const lastArgs = (): string[] =>
    JSON.parse(fs.readFileSync(argsFile, 'utf8'));

  describe('fetchInfo', () => {
    it('IMP-04 reads the title, the channel and the duration', async () => {
      const info = await source().fetchInfo(
        VIDEO,
        new AbortController().signal,
      );

      expect(info).toEqual({
        title: 'Me at the zoo',
        channel: 'jawed',
        durationSeconds: 19,
        isLive: false,
        unavailable: false,
      });
    });

    it('IMP-06 N3 gives yt-dlp only the watch URL built from the id, with no config file and no playlist', async () => {
      await source().fetchInfo(VIDEO, new AbortController().signal);

      const args = lastArgs();
      expect(args.at(-1)).toBe(`https://www.youtube.com/watch?v=${VIDEO}`);
      expect(args.at(-2)).toBe('--');
      expect(args).toEqual(
        expect.arrayContaining([
          '--ignore-config',
          '--no-playlist',
          '-J',
          '--skip-download',
        ]),
      );
    });

    it.each(['is_live', 'is_upcoming', 'post_live'])(
      'STAT-03 flags a %s video as live',
      async (liveStatus) => {
        process.env.FAKE_LIVE_STATUS = liveStatus;

        const info = await source().fetchInfo(
          VIDEO,
          new AbortController().signal,
        );

        expect(info.isLive).toBe(true);
      },
    );

    it.each(['private', 'premium_only', 'subscriber_only', 'needs_auth'])(
      'STAT-03 flags a %s video as unavailable',
      async (availability) => {
        process.env.FAKE_AVAILABILITY = availability;

        const info = await source().fetchInfo(
          VIDEO,
          new AbortController().signal,
        );

        expect(info.unavailable).toBe(true);
      },
    );

    it('STAT-03 throws unavailable when yt-dlp says the video is unavailable', async () => {
      process.env.FAKE_YT_DLP = 'unavailable';

      await expect(
        source().fetchInfo(VIDEO, new AbortController().signal),
      ).rejects.toBeInstanceOf(YoutubeVideoUnavailableException);
    });

    it('STAT-05 throws a source error when YouTube limits the server', async () => {
      process.env.FAKE_YT_DLP = 'rate-limited';

      await expect(
        source().fetchInfo(VIDEO, new AbortController().signal),
      ).rejects.toBeInstanceOf(YoutubeSourceException);
    });

    it.each([
      ['metadata that is not JSON', 'not-json'],
      ['metadata over 16 MB', 'huge-info'],
    ])('STAT-05 throws a source error for %s', async (_name, mode) => {
      process.env.FAKE_YT_DLP = mode;

      await expect(
        source().fetchInfo(VIDEO, new AbortController().signal),
      ).rejects.toBeInstanceOf(YoutubeSourceException);
    });

    it('STAT-05 throws a source error when yt-dlp is not installed', async () => {
      await expect(
        source({ YT_DLP_PATH: '/nonexistent/yt-dlp' }).fetchInfo(
          VIDEO,
          new AbortController().signal,
        ),
      ).rejects.toBeInstanceOf(YoutubeSourceException);
    });

    it('STAT-05 stops yt-dlp when the import is aborted', async () => {
      process.env.FAKE_YT_DLP = 'hang';
      const controller = new AbortController();

      const pending = source().fetchInfo(VIDEO, controller.signal);
      setTimeout(() => controller.abort('timeout'), 200);

      await expect(pending).rejects.toBe('timeout');
    });
  });

  describe('openMp3', () => {
    it('IMP-02 yields the audio yt-dlp downloads, through ffmpeg', async () => {
      const bytes = await collect(
        source().openMp3(VIDEO, new AbortController().signal),
      );

      expect(Buffer.compare(bytes, fs.readFileSync(SHORT_MP3))).toBe(0);
      const args = lastArgs();
      expect(args.at(-1)).toBe(`https://www.youtube.com/watch?v=${VIDEO}`);
      expect(args).toEqual(
        expect.arrayContaining(['-o', '-', '--ignore-config']),
      );
    });

    it('STAT-03 throws unavailable when yt-dlp fails on the video', async () => {
      process.env.FAKE_YT_DLP = 'unavailable';

      await expect(
        collect(source().openMp3(VIDEO, new AbortController().signal)),
      ).rejects.toBeInstanceOf(YoutubeVideoUnavailableException);
    });

    it('STAT-05 throws a source error when ffmpeg fails', async () => {
      process.env.FAKE_FFMPEG = 'fail';

      await expect(
        collect(source().openMp3(VIDEO, new AbortController().signal)),
      ).rejects.toThrow(/^ffmpeg failed: pipe:0: Invalid data/);
    });

    it('STAT-05 throws a source error when ffmpeg is not installed', async () => {
      await expect(
        collect(
          source({ FFMPEG_PATH: '/nonexistent/ffmpeg' }).openMp3(
            VIDEO,
            new AbortController().signal,
          ),
        ),
      ).rejects.toBeInstanceOf(YoutubeSourceException);
    });

    it('STAT-05 stops both programs when the import is aborted', async () => {
      process.env.FAKE_YT_DLP = 'hang';
      const controller = new AbortController();

      const pending = collect(source().openMp3(VIDEO, controller.signal));
      setTimeout(() => controller.abort('timeout'), 200);

      await expect(pending).rejects.toBe('timeout');
    });
  });

  describe('start-up', () => {
    it('STAT-05 logs an error at start-up when a program cannot run', async () => {
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await source({
        FFMPEG_PATH: '/nonexistent/ffmpeg',
      }).onApplicationBootstrap();

      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0][0])).toMatch(
        /^ffmpeg cannot run \(\/nonexistent\/ffmpeg\)/,
      );
    });

    it('STAT-05 logs nothing when both programs run', async () => {
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await source().onApplicationBootstrap();

      expect(error).not.toHaveBeenCalled();
    });
  });
});

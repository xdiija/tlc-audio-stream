import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { youtubeWatchUrl } from '@src/core/entity/youtube-video.js';
import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import {
  YoutubeSource,
  type YoutubeVideoInfo,
} from '@src/core/port/youtube-source.js';
import { classifyYtDlpError } from '@src/youtube/yt-dlp-errors.js';
import {
  readYoutubeToolsConfig,
  type YoutubeToolsConfig,
} from '@src/youtube/youtube.config.js';
import { type ChildProcess, execFile, spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAX_INFO_BYTES = 16 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;
const LIVE_STATUSES = new Set(['is_live', 'is_upcoming', 'post_live']);
const NOT_PUBLIC = new Set([
  'private',
  'premium_only',
  'subscriber_only',
  'needs_auth',
]);

/**
 * The real YouTube: `yt-dlp` for the metadata and the audio, piped into `ffmpeg` for the MP3.
 * Both run as child processes with no shell, and `yt-dlp` is only ever given a watch URL built
 * from a checked id, with `--ignore-config` so no config file can point it elsewhere (N3).
 */
@Injectable()
export class YtDlpYoutubeSource
  extends YoutubeSource
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(YtDlpYoutubeSource.name);
  private readonly tools: YoutubeToolsConfig;

  constructor(config: ConfigService) {
    super();
    this.tools = readYoutubeToolsConfig(config);
  }

  /** A missing program makes every import fail: say so at start-up, without failing it. */
  async onApplicationBootstrap(): Promise<void> {
    for (const [name, file, flag] of [
      ['yt-dlp', this.tools.ytDlpPath, '--version'],
      ['ffmpeg', this.tools.ffmpegPath, '-version'],
    ] as const) {
      try {
        await new Promise<void>((resolve, reject) =>
          execFile(file, [flag], { timeout: 10_000 }, (error) =>
            error ? reject(error) : resolve(),
          ),
        );
      } catch (error) {
        this.logger.error(
          `${name} cannot run (${file}): every YouTube import will fail with source_error. ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  async fetchInfo(
    videoId: string,
    signal: AbortSignal,
  ): Promise<YoutubeVideoInfo> {
    const child = spawn(
      this.tools.ytDlpPath,
      [
        ...this.commonArgs(),
        '-J',
        '--skip-download',
        '--',
        youtubeWatchUrl(videoId),
      ],
      { signal, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const exit = exitOf(child);
    const stderr = tail(child.stderr);
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_INFO_BYTES) {
        tooBig = true;
        child.kill('SIGKILL');
        return;
      }
      chunks.push(chunk);
    });
    const { code, error } = await exit;
    signal.throwIfAborted();
    if (tooBig) {
      throw new YoutubeSourceException('yt-dlp printed too much metadata.');
    }
    if (error) {
      throw new YoutubeSourceException(
        `yt-dlp could not run: ${error.message}`,
      );
    }
    if (code !== 0) {
      throw classifyYtDlpError(stderr());
    }
    let info: Record<string, unknown>;
    try {
      info = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new YoutubeSourceException(
        'yt-dlp printed metadata that is not JSON.',
      );
    }
    const duration = info.duration;
    return {
      title: info.title,
      channel: info.channel ?? info.uploader,
      durationSeconds:
        typeof duration === 'number' && Number.isFinite(duration)
          ? duration
          : null,
      isLive:
        info.is_live === true ||
        (typeof info.live_status === 'string' &&
          LIVE_STATUSES.has(info.live_status)),
      unavailable:
        typeof info.availability === 'string' &&
        NOT_PUBLIC.has(info.availability),
    };
  }

  async *openMp3(
    videoId: string,
    signal: AbortSignal,
  ): AsyncIterable<Uint8Array> {
    const ytDlp = spawn(
      this.tools.ytDlpPath,
      [
        ...this.commonArgs(),
        '--quiet',
        '-f',
        'bestaudio/best',
        '-o',
        '-',
        '--',
        youtubeWatchUrl(videoId),
      ],
      { signal, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const ffmpeg = spawn(
      this.tools.ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        'pipe:0',
        '-vn',
        '-f',
        'mp3',
        '-b:a',
        '128k',
        'pipe:1',
      ],
      { signal, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const ytDlpExit = exitOf(ytDlp);
    const ffmpegExit = exitOf(ffmpeg);
    const ytDlpErr = tail(ytDlp.stderr);
    const ffmpegErr = tail(ffmpeg.stderr);
    // A broken pipe when either side stops is reported by the exit codes below.
    const piped = pipeline(ytDlp.stdout, ffmpeg.stdin).catch(() => undefined);
    try {
      for await (const chunk of ffmpeg.stdout as AsyncIterable<Buffer>) {
        yield chunk;
      }
      const [ytDlpResult, ffmpegResult] = await Promise.all([
        ytDlpExit,
        ffmpegExit,
        piped,
      ]);
      signal.throwIfAborted();
      if (ytDlpResult.error || ffmpegResult.error) {
        const error = ytDlpResult.error ?? ffmpegResult.error;
        throw new YoutubeSourceException(
          `The audio could not be converted: ${error?.message}`,
        );
      }
      if (ytDlpResult.code !== 0) {
        throw classifyYtDlpError(ytDlpErr());
      }
      if (ffmpegResult.code !== 0) {
        throw new YoutubeSourceException(
          `ffmpeg failed: ${ffmpegErr().trim() || `exit ${ffmpegResult.code}`}`,
        );
      }
    } finally {
      // Stopped early (an error, the size limit, an abort): nothing keeps running.
      for (const child of [ytDlp, ffmpeg]) {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGKILL');
        }
      }
    }
  }

  private commonArgs(): string[] {
    return [
      '--ignore-config',
      '--no-playlist',
      '--no-warnings',
      // YouTube serves fewer formats without a JavaScript runtime (spec External behavior).
      '--js-runtimes',
      `node:${process.execPath}`,
    ];
  }
}

/** How a child ended: its exit code, or the error that kept it from running (or aborted it). */
function exitOf(
  child: ChildProcess,
): Promise<{ code: number | null; error?: Error }> {
  return new Promise((resolve) => {
    child.once('error', (error) => resolve({ code: null, error }));
    child.once('close', (code) => resolve({ code }));
  });
}

/** The last 64 KB a stream wrote, as text. */
function tail(stream: Readable): () => string {
  let text = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    text = (text + chunk).slice(-MAX_STDERR_BYTES);
  });
  return () => text;
}

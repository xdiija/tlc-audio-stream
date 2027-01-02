import { Logger } from '@nestjs/common';
import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import {
  YoutubeSource,
  type YoutubeVideoInfo,
} from '@src/core/port/youtube-source.js';
import {
  IMPORT_TIMEOUT_MS,
  Mp3TooLargeError,
  mp3Guard,
  YoutubeImportService,
} from '@src/core/service/youtube-import.service.js';
import type { TrackRepository } from '@src/persistence/repository/track.repository.js';
import type { AudioMetadataService } from '@src/persistence/storage/audio-metadata.service.js';
import type { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

const ID3 = Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1');

async function* chunks(...parts: Buffer[]): AsyncIterable<Uint8Array> {
  for (const part of parts) {
    yield part;
  }
}

async function collect(bytes: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const out: Buffer[] = [];
  for await (const chunk of bytes) {
    out.push(Buffer.from(chunk));
  }
  return Buffer.concat(out);
}

describe('mp3Guard', () => {
  it('IMP-02 passes an MP3 on unchanged, even when its first chunks are tiny', async () => {
    const body = Buffer.concat([ID3, Buffer.alloc(100, 7)]);

    const out = await collect(
      mp3Guard(
        chunks(body.subarray(0, 1), body.subarray(1, 2), body.subarray(2)),
      ),
    );

    expect(Buffer.compare(out, body)).toBe(0);
  });

  it('STAT-04 lets through an MP3 of exactly the limit', async () => {
    const out = await collect(mp3Guard(chunks(ID3, Buffer.alloc(90)), 100));

    expect(out.length).toBe(100);
  });

  it('STAT-04 throws Mp3TooLargeError one byte past the limit', async () => {
    await expect(
      collect(mp3Guard(chunks(ID3, Buffer.alloc(91)), 100)),
    ).rejects.toBeInstanceOf(Mp3TooLargeError);
  });

  it('STAT-05 N4 refuses bytes that are not an MP3', async () => {
    await expect(
      collect(mp3Guard(chunks(Buffer.from('<html>not audio</html>')))),
    ).rejects.toBeInstanceOf(YoutubeSourceException);
  });

  it('STAT-05 refuses a body that ends before it can be recognized', async () => {
    await expect(
      collect(mp3Guard(chunks(Buffer.from('ID')))),
    ).rejects.toBeInstanceOf(YoutubeSourceException);
  });
});

describe('YoutubeImportService', () => {
  const OWNER = '00000000-0000-4000-8000-000000000001';

  /** A source whose audio never comes: only an abort ends it. */
  class HangingSource extends YoutubeSource {
    fetchInfo(): Promise<YoutubeVideoInfo> {
      return Promise.resolve({
        title: 'x',
        channel: 'y',
        durationSeconds: 1,
        isLive: false,
        unavailable: false,
      });
    }

    async *openMp3(
      _videoId: string,
      signal: AbortSignal,
    ): AsyncIterable<Uint8Array> {
      await new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason as Error)),
      );
      yield Buffer.alloc(0);
    }
  }

  function setUp() {
    const trackRepository = {
      createImport: vi.fn(async (track) => track),
      applyMetadata: vi.fn(async () => undefined),
      setPendingKey: vi.fn(async (_id: string, _key: string) => true),
      completeImport: vi.fn(async () => true),
      failImport: vi.fn(async () => undefined),
      failStaleImports: vi.fn(async () => [] as string[]),
    };
    const mediaStorageService = {
      put: vi.fn(async (_key: string, body: AsyncIterable<Uint8Array>) => ({
        size: (await collect(body)).length,
      })),
      delete: vi.fn(async () => undefined),
    };
    const service = new YoutubeImportService(
      trackRepository as unknown as TrackRepository,
      mediaStorageService as unknown as MediaStorageService,
      {
        readDurationInSeconds: vi.fn(async () => 1),
      } as unknown as AudioMetadataService,
      new HangingSource(),
    );
    return { service, trackRepository, mediaStorageService };
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('STAT-05 ends an import that runs past 10 minutes as source_error and deletes its file', async () => {
    vi.useFakeTimers();
    const { service, trackRepository, mediaStorageService } = setUp();

    const track = await service.startImport(OWNER, {
      url: 'https://youtu.be/jNQXAC9IVRw',
    });
    await vi.advanceTimersByTimeAsync(IMPORT_TIMEOUT_MS - 1);
    expect(trackRepository.failImport).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await vi.waitFor(() =>
      expect(trackRepository.failImport).toHaveBeenCalledWith(
        track.getId(),
        'source_error',
      ),
    );
    const key = trackRepository.setPendingKey.mock.calls[0][1];
    expect(mediaStorageService.delete).toHaveBeenCalledWith([key]);
    expect(trackRepository.completeImport).not.toHaveBeenCalled();
  });

  it('STAT-05 sweeps imports stale for 11 minutes and deletes the files they left', async () => {
    const { service, trackRepository, mediaStorageService } = setUp();
    trackRepository.failStaleImports.mockResolvedValue([
      'audio/a.mp3',
      'audio/b.mp3',
    ]);

    await service.sweepStaleImports();

    expect(trackRepository.failStaleImports).toHaveBeenCalledWith(11);
    expect(mediaStorageService.delete).toHaveBeenCalledWith(['audio/a.mp3']);
    expect(mediaStorageService.delete).toHaveBeenCalledWith(['audio/b.mp3']);
  });

  it('STAT-05 keeps sweeping on the next minute when a sweep fails', async () => {
    const { service, trackRepository } = setUp();
    trackRepository.failStaleImports.mockRejectedValue(new Error('db down'));
    const logged = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(service.sweepStaleImports()).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith(
      'Could not sweep stale YouTube imports; retrying in a minute',
      expect.stringContaining('db down'),
    );
  });
});

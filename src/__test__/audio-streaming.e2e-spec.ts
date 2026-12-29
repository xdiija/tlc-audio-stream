import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { AppModule } from '@src/app.module.js';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { signedInAgent, signUp } from '@src/__test__/support/auth.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import fs from 'fs';
import request from 'supertest';

const SAMPLE_MP3 = './test/fixtures/sample.mp3';
const SAMPLE_JPG = './test/fixtures/sample.jpg';

/** supertest buffers a binary body only with a parser. */
function binary(
  res: request.Response,
  done: (err: Error | null, body: Buffer) => void,
) {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(chunks)));
}

describe('MediaPlayerController (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let trackManagementService: TrackManagementService;
  let trackRepository: TrackRepository;
  // Stands in for MinIO, so the tests don't need it running.
  const disk = new InMemoryDisk();
  const throttlerStorage = new ResettableThrottlerStorage();
  const sampleBytes = fs.readFileSync(SAMPLE_MP3);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
      // Sign-ups send a verification email: kept in memory, never sent.
      // Each test starts with no request counted against the limits.
      .overrideProvider(getStorageToken())
      .useValue(throttlerStorage)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();

    app = module.createNestApplication();
    await app.init();

    trackManagementService = module.get(TrackManagementService);
    trackRepository = module.get(TrackRepository);
  });

  // Every request is made by a signed-in user (AUTH-16).
  let api: Awaited<ReturnType<typeof signedInAgent>>;

  beforeEach(async () => {
    api = await signedInAgent(app);
  });

  afterEach(async () => {
    throttlerStorage.reset();
    await trackRepository.clear();
    await module.get(UserRepository).clear();
    disk.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  /** A track whose MP3 is already in storage, the way an upload leaves it. */
  async function storedTrack() {
    await disk.put('audio/sample.mp3', sampleBytes, {
      contentType: 'audio/mpeg',
    });
    const { user } = await signUp(app);
    return trackManagementService.createTrack({
      ownerId: user.id,
      title: 'Silence',
      artist: 'Nobody',
      audioKey: 'audio/sample.mp3',
      audioBytes: sampleBytes.length,
    });
  }

  describe('GET /stream/:audioId', () => {
    it('PLAY-01 returns 200 with Content-Type audio/mpeg and the whole file', async () => {
      const track = await storedTrack();

      const response = await api
        .get(`/stream/${track.getAudio().getId()}`)
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.OK);

      expect(response.headers['content-type']).toBe('audio/mpeg');
      expect(Buffer.compare(response.body, sampleBytes)).toBe(0);
    });

    it('PLAY-02 answers Range: bytes=0-99 with 206, Content-Range and exactly 100 bytes', async () => {
      const track = await storedTrack();

      const response = await api
        .get(`/stream/${track.getAudio().getId()}`)
        .set('Range', 'bytes=0-99')
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.PARTIAL_CONTENT);

      expect(response.headers['content-range']).toBe(
        `bytes 0-99/${sampleBytes.length}`,
      );
      expect(response.body).toHaveLength(100);
      expect(Buffer.compare(response.body, sampleBytes.subarray(0, 100))).toBe(
        0,
      );
    });

    it('PLAY-03 returns 404 for a UUID that is not an audio', async () => {
      await api
        .get('/stream/45705b56-a47f-4869-b736-8f6626c940f8')
        .expect(HttpStatus.NOT_FOUND)
        .expect({
          message:
            'audio with id 45705b56-a47f-4869-b736-8f6626c940f8 not found',
          error: 'Not Found',
          statusCode: 404,
        });
    });

    it('PLAY-04 returns 400 when the audio id is not a UUID', async () => {
      await api.get('/stream/not-a-uuid').expect(HttpStatus.BAD_REQUEST);
    });

    it('TRK-13 streams back the exact bytes uploaded through POST /tracks', async () => {
      const upload = await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);

      // Responses carry no storage key (user-library RESP-02): read it from the saved row.
      const saved = await trackRepository.findById(upload.body.id);
      const stored = await disk.get(saved!.getAudio().getUrl());
      const storedBytes = Buffer.concat(await stored.body.toArray());
      expect(Buffer.compare(storedBytes, sampleBytes)).toBe(0);

      const response = await api
        .get(`/stream/${upload.body.audio.id}`)
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.OK);
      expect(Buffer.compare(response.body, sampleBytes)).toBe(0);
    });
  });
});

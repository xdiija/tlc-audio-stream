import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { AppModule } from '@src/app.module.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { signedInAgent } from '@src/__test__/support/auth.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import fs from 'fs';
import request from 'supertest';

const SAMPLE_MP3 = './test/fixtures/sample.mp3';
const SAMPLE_JPG = './test/fixtures/sample.jpg';
const NOT_AUDIO = './test/fixtures/not-audio.mp3';
const NO_DURATION = './test/fixtures/no-duration.mp3';
const MAX_AUDIO_BYTES = 52_428_800;
const MAX_COVER_BYTES = 10_485_760;
const INVALID_FILE_TYPE = {
  message: 'Invalid file type. Only audio/mpeg and image/jpeg are supported.',
  error: 'Bad Request',
  statusCode: 400,
};
const SAMPLE_MP3_BYTES = fs.statSync(SAMPLE_MP3).size; // 417010

/** Collects a binary body into a Buffer (supertest only buffers text by default). */
function binary(
  res: request.Response,
  done: (err: Error | null, body: Buffer) => void,
) {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(chunks)));
}

describe('TrackController (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let trackRepository: TrackRepository;
  let prismaService: PrismaService;
  // Stands in for MinIO, so the tests don't need it running.
  const disk = new InMemoryDisk();
  const throttlerStorage = new ResettableThrottlerStorage();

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

    trackRepository = module.get(TrackRepository);
    prismaService = module.get(PrismaService);
  });

  // Every request is made by a signed-in user (AUTH-16).
  let api: Awaited<ReturnType<typeof signedInAgent>>;

  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2023-01-01'));
    api = await signedInAgent(app);
  });

  afterEach(async () => {
    throttlerStorage.reset();
    vi.useRealTimers();
    vi.restoreAllMocks();
    await trackRepository.clear();
    await module.get(UserRepository).clear();
    disk.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  function uploadSample() {
    return api
      .post('/tracks')
      .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
      .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
      .field('title', 'Silence')
      .field('artist', 'Nobody');
  }

  describe('/tracks (POST)', () => {
    it('TRK-13 stores the exact bytes uploaded, and the track’s stream link plays them back', async () => {
      const sampleBytes = fs.readFileSync(SAMPLE_MP3);
      const upload = await uploadSample().expect(HttpStatus.CREATED);
      // Responses carry no storage key (user-library RESP-02): read it from the saved row.
      const saved = await trackRepository.findById(upload.body.id);
      const stored = await disk.get(saved!.getAudio().getUrl());
      const storedBytes = Buffer.concat(await stored.body.toArray());
      expect(Buffer.compare(storedBytes, sampleBytes)).toBe(0);

      // GET /stream/:audioId is gone; the signed link replaces it (user-library LINK-09).
      const link = await api
        .get(`/tracks/${upload.body.id}/stream-url`)
        .expect(HttpStatus.OK);
      const response = await request(app.getHttpServer())
        .get(new URL(link.body.url).pathname)
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.OK);
      expect(Buffer.compare(response.body, sampleBytes)).toBe(0);
    });

    it('TRK-01 returns 201 with the track, its audio and its cover', async () => {
      const response = await uploadSample().expect(HttpStatus.CREATED);

      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        title: 'Silence',
        artist: 'Nobody',
        duration: 26,
        // No storage key: the cover is a signed link (user-library RESP-01).
        audio: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          sizeInKb: Math.ceil(SAMPLE_MP3_BYTES / 1024),
        },
        cover: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          url: expect.stringMatching(
            /^http:\/\/api\.test\/media\/[\w-]+\.[\w-]{43}$/,
          ),
        },
        createdAt: expect.stringMatching(/^2023-01-01T/),
        updatedAt: expect.stringMatching(/^2023-01-01T/),
      });

      const saved = await trackRepository.findById(response.body.id);
      expect(saved?.getTitle()).toBe('Silence');
      expect(saved?.getArtist()).toBe('Nobody');
      expect(saved?.getAudio().getId()).toBe(response.body.audio.id);
      expect(saved?.getCover()?.getId()).toBe(response.body.cover.id);
    });

    it('TRK-02 stores the audio under audio/<uuid>.mp3 and the cover under covers/<uuid>.jpg', async () => {
      const response = await uploadSample().expect(HttpStatus.CREATED);
      // The keys are read from the saved row: responses carry none (user-library RESP-02).
      const saved = await trackRepository.findById(response.body.id);
      const audioKey = saved?.getAudio().getUrl();
      const coverKey = saved?.getCover()?.getUrl();

      expect(audioKey).toMatch(/^audio\/[0-9a-f-]{36}\.mp3$/);
      expect(coverKey).toMatch(/^covers\/[0-9a-f-]{36}\.jpg$/);
      expect(disk.keys()).toEqual(expect.arrayContaining([audioKey, coverKey]));
      expect(disk.keys()).toHaveLength(2);
      expect(saved?.getAudio().getId()).toBe(response.body.audio.id);
      expect(saved?.getCover()?.getId()).toBe(response.body.cover.id);
    });

    it('TRK-04 saves and returns the duration read from the MP3, rounded to whole seconds', async () => {
      const response = await uploadSample().expect(HttpStatus.CREATED);

      // sample.mp3 is 1000 MPEG-1 Layer III frames at 44.1 kHz: about 26.1 s.
      expect(response.body.duration).toBe(26);
      const saved = await trackRepository.findById(response.body.id);
      expect(saved?.getAudio().getDuration()).toBe(26);
    });

    it('TRK-15 saves and returns sizeInKb as Math.ceil(bytes / 1024)', async () => {
      const response = await uploadSample().expect(HttpStatus.CREATED);

      expect(response.body.audio.sizeInKb).toBe(408); // ceil(417010 / 1024)
      const saved = await trackRepository.findById(response.body.id);
      expect(saved?.getAudio().getSizeInKb()).toBe(408);
    });

    it('TRK-03 creates the track with cover: null when no cover is sent', async () => {
      const response = await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);

      expect(response.body.cover).toBeNull();
      const saved = await trackRepository.findById(response.body.id);
      expect(saved?.getAudio().getUrl()).toMatch(/^audio\/.+\.mp3$/);
      expect(saved?.getCover()).toBeUndefined();
      expect(disk.keys()).toEqual([saved?.getAudio().getUrl()]);
    });

    it('TRK-05 rejects a request without audio with 400 and deletes the cover', async () => {
      await api
        .post('/tracks')
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect({
          message: 'The audio file is required.',
          error: 'Bad Request',
          statusCode: 400,
        });

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-07 rejects text declared as audio/mpeg with 400 and stores nothing', async () => {
      await api
        .post('/tracks')
        .attach('audio', NOT_AUDIO, { contentType: 'audio/mpeg' })
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect(INVALID_FILE_TYPE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-07 rejects a JPEG sent as audio/mpeg in the audio field with 400 and stores nothing', async () => {
      await api
        .post('/tracks')
        .attach('audio', SAMPLE_JPG, {
          filename: 'song.mp3',
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect(INVALID_FILE_TYPE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-08 rejects an MP3 sent as the cover with 400 and deletes both files', async () => {
      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', SAMPLE_MP3, {
          filename: 'cover.jpg',
          contentType: 'image/jpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect(INVALID_FILE_TYPE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-08 rejects text sent as the cover with 400 and deletes both files', async () => {
      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', NOT_AUDIO, {
          filename: 'cover.jpg',
          contentType: 'image/jpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect(INVALID_FILE_TYPE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it.each([
      ['without a title', { artist: 'Nobody' }],
      ['with a blank title', { title: '   ', artist: 'Nobody' }],
      ['without an artist', { title: 'Silence' }],
      ['with an empty artist', { title: 'Silence', artist: '' }],
    ])(
      'TRK-06 rejects an upload %s with 400 and deletes the files',
      async (_name, fields: { title?: string; artist?: string }) => {
        const req = api
          .post('/tracks')
          .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
          .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' });
        if (fields.title !== undefined) req.field('title', fields.title);
        if (fields.artist !== undefined) req.field('artist', fields.artist);

        await req.expect(HttpStatus.BAD_REQUEST).expect({
          message: 'title and artist are required.',
          error: 'Bad Request',
          statusCode: 400,
        });

        expect(await prismaService.track.count()).toBe(0);
        expect(disk.keys()).toEqual([]);
      },
    );

    it('TRK-16 rejects a title sent twice with 400 and deletes the files', async () => {
      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .field('title', 'One')
        .field('title', 'Two')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect({
          message:
            'title and artist must be single strings of at most 200 characters.',
          error: 'Bad Request',
          statusCode: 400,
        });

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-16 rejects an artist longer than 200 characters with 400 and deletes the files', async () => {
      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .field('title', 'Silence')
        .field('artist', 'b'.repeat(201))
        .expect(HttpStatus.BAD_REQUEST)
        .expect({
          message:
            'title and artist must be single strings of at most 200 characters.',
          error: 'Bad Request',
          statusCode: 400,
        });

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-09 rejects an audio over 50 MB with 413 and stores nothing', async () => {
      const mp3 = fs.readFileSync(SAMPLE_MP3);
      const oversized = Buffer.concat([
        mp3,
        Buffer.alloc(MAX_AUDIO_BYTES + 1 - mp3.length),
      ]);

      await api
        .post('/tracks')
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .attach('audio', oversized, {
          filename: 'big.mp3',
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.PAYLOAD_TOO_LARGE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-09 accepts an audio of exactly 50 MB', async () => {
      const mp3 = fs.readFileSync(SAMPLE_MP3);
      const atLimit = Buffer.concat([
        mp3,
        Buffer.alloc(MAX_AUDIO_BYTES - mp3.length),
      ]);

      await api
        .post('/tracks')
        .attach('audio', atLimit, {
          filename: 'big.mp3',
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);
    });

    it('TRK-10 rejects a cover over 10 MB with 413 and deletes both files', async () => {
      const jpg = fs.readFileSync(SAMPLE_JPG);
      const oversized = Buffer.concat([
        jpg,
        Buffer.alloc(MAX_COVER_BYTES + 1 - jpg.length),
      ]);

      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', oversized, {
          filename: 'big.jpg',
          contentType: 'image/jpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.PAYLOAD_TOO_LARGE);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-10 accepts a cover of exactly 10 MB', async () => {
      const jpg = fs.readFileSync(SAMPLE_JPG);
      const atLimit = Buffer.concat([
        jpg,
        Buffer.alloc(MAX_COVER_BYTES - jpg.length),
      ]);

      await api
        .post('/tracks')
        .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
        .attach('cover', atLimit, {
          filename: 'big.jpg',
          contentType: 'image/jpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);
    });

    it('TRK-11 rejects an MP3 whose duration cannot be read with 400 and deletes the files', async () => {
      await api
        .post('/tracks')
        .attach('audio', NO_DURATION, { contentType: 'audio/mpeg' })
        .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.BAD_REQUEST)
        .expect({
          message: 'Could not read the audio duration.',
          error: 'Bad Request',
          statusCode: 400,
        });

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('TRK-12 answers 500 and deletes the files when the database write fails', async () => {
      vi.spyOn(trackRepository, 'create').mockRejectedValue(
        new Error('database down'),
      );

      await uploadSample().expect(HttpStatus.INTERNAL_SERVER_ERROR);

      expect(await prismaService.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it.each([
      ['a JSON body', 'application/json', '{"title":"a","artist":"b"}'],
      [
        'a urlencoded body',
        'application/x-www-form-urlencoded',
        'title=a&artist=b',
      ],
    ])(
      'TRK-05 rejects %s without audio with 400',
      async (_name, contentType, payload) => {
        await api
          .post('/tracks')
          .set('Content-Type', contentType)
          .send(payload)
          .expect(HttpStatus.BAD_REQUEST)
          .expect({
            message: 'The audio file is required.',
            error: 'Bad Request',
            statusCode: 400,
          });

        expect(await prismaService.track.count()).toBe(0);
      },
    );
  });
});

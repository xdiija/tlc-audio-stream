import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import {
  signedInUser,
  signUp,
  TEST_PASSWORD,
} from '@src/__test__/support/auth.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import {
  FakeYoutubeSource,
  SHORT_MP3_BYTES,
} from '@src/__test__/support/youtube.js';
import { AppModule } from '@src/app.module.js';
import { detectMp3 } from '@src/core/entity/mp3.js';
import { YoutubeVideoUnavailableException } from '@src/core/exception/youtube-video-unavailable.exception.js';
import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import { YoutubeSource } from '@src/core/port/youtube-source.js';
import { YoutubeImportService } from '@src/core/service/youtube-import.service.js';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

const VIDEO = 'jNQXAC9IVRw';
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO}`;
const SHORT_MP3 = './test/fixtures/short.mp3';

type Api = Awaited<ReturnType<typeof signedInUser>>['api'];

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

describe('YouTube import (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prisma: PrismaService;
  const disk = new InMemoryDisk();
  const youtube = new FakeYoutubeSource();
  const throttlerStorage = new ResettableThrottlerStorage();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
      .overrideProvider(getStorageToken())
      .useValue(throttlerStorage)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .overrideProvider(YoutubeSource)
      .useValue(youtube)
      .compile();
    app = module.createNestApplication();
    await app.init();
    prisma = module.get(PrismaService);
  });

  afterEach(async () => {
    youtube.reset();
    throttlerStorage.reset();
    // Let jobs released by `reset` settle before their rows go.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await module.get(TrackRepository).clear();
    await module.get(UserRepository).clear();
    disk.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  function startImport(api: Api, body: Record<string, unknown> = {}) {
    return api.post('/tracks/import').send({ url: WATCH_URL, ...body });
  }

  /** Polls the track until its status leaves `importing`. */
  async function settled(api: Api, id: string) {
    return vi.waitFor(
      async () => {
        const response = await api.get(`/tracks/${id}`).expect(HttpStatus.OK);
        expect(response.body.status).not.toBe('importing');
        return response.body;
      },
      { timeout: 5000, interval: 25 },
    );
  }

  describe('importing a video', () => {
    it('IMP-01 answers 202 with a new track importing, owned by the signed-in user', async () => {
      const a = await signedInUser(app);
      const other = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });

      // A user id in the body is not who owns the import.
      const response = await startImport(a.api, {
        userId: other.user.id,
        ownerId: other.user.id,
      }).expect(HttpStatus.ACCEPTED);

      expect(response.body).toEqual(
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          status: 'importing',
          failureReason: null,
        }),
      );
      const row = await prisma.track.findUnique({
        where: { id: response.body.id },
      });
      expect(row?.userId).toBe(a.user.id);
      expect(row?.status).toBe('importing');
      expect(row?.sourceVideoId).toBe(VIDEO);
    });

    it('IMP-02 ends ready with an MP3 that plays through its stream link', async () => {
      const a = await signedInUser(app);
      const response = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const track = await settled(a.api, response.body.id);

      expect(track.status).toBe('ready');
      expect(track.failureReason).toBeNull();
      // short.mp3 is a 1-second MP3.
      expect(track.duration).toBe(1);
      expect(track.audio).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        sizeInKb: Math.ceil(SHORT_MP3_BYTES.length / 1024),
      });
      const { body: link } = await a.api
        .get(`/tracks/${track.id}/stream-url`)
        .expect(HttpStatus.OK);
      const media = await request(app.getHttpServer())
        .get(new URL(link.url).pathname)
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.OK);
      expect(Buffer.compare(media.body, SHORT_MP3_BYTES)).toBe(0);
      expect(detectMp3(media.body)).toBe('audio/mpeg');
      expect(media.body.length).toBeLessThanOrEqual(50 * 1024 * 1024);
    });

    it('IMP-02 serves the imported file as the download link too', async () => {
      const a = await signedInUser(app);
      const response = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      const track = await settled(a.api, response.body.id);

      const { body: link } = await a.api
        .get(`/tracks/${track.id}/download-url`)
        .expect(HttpStatus.OK);
      const media = await request(app.getHttpServer())
        .get(new URL(link.url).pathname)
        .buffer(true)
        .parse(binary)
        .expect(HttpStatus.OK);
      expect(Buffer.compare(media.body, SHORT_MP3_BYTES)).toBe(0);
      expect(media.headers['content-disposition']).toMatch(/^attachment;/);
    });
  });

  describe('status', () => {
    it('STAT-01 answers an upload as ready with no failure reason', async () => {
      const a = await signedInUser(app);

      const response = await a.api
        .post('/tracks')
        .attach('audio', SHORT_MP3, { contentType: 'audio/mpeg' })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);

      expect(response.body.status).toBe('ready');
      expect(response.body.failureReason).toBeNull();
    });

    it('STAT-01 answers status and failureReason in the import, the listing and the detail', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const list = await a.api.get('/tracks').expect(HttpStatus.OK);
      const detail = await a.api
        .get(`/tracks/${started.body.id}`)
        .expect(HttpStatus.OK);

      for (const body of [started.body, list.body.items[0], detail.body]) {
        expect(body.status).toBe('importing');
        expect(body.failureReason).toBeNull();
      }
    });

    it('STAT-02 answers duration and audio as null while the track is importing', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const detail = await a.api
        .get(`/tracks/${started.body.id}`)
        .expect(HttpStatus.OK);

      for (const body of [started.body, detail.body]) {
        expect(body.duration).toBeNull();
        expect(body.audio).toBeNull();
      }
    });

    it('STAT-02 answers duration and audio as null when the import failed', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { mp3Error: new Error('boom') });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const track = await settled(a.api, started.body.id);

      expect(track.status).toBe('failed');
      expect(track.duration).toBeNull();
      expect(track.audio).toBeNull();
    });
  });

  describe('links and access', () => {
    it.each([
      `https://youtu.be/${VIDEO}`,
      `https://www.youtube.com/shorts/${VIDEO}`,
      `https://music.youtube.com/watch?v=${VIDEO}`,
      `https://m.youtube.com/watch?v=${VIDEO}`,
      `http://youtube.com/watch?v=${VIDEO}`,
    ])('IMP-05 imports %s as the same video', async (url) => {
      const a = await signedInUser(app);

      const response = await a.api
        .post('/tracks/import')
        .send({ url })
        .expect(HttpStatus.ACCEPTED);

      const row = await prisma.track.findUnique({
        where: { id: response.body.id },
      });
      expect(row?.sourceVideoId).toBe(VIDEO);
      await settled(a.api, response.body.id);
      expect(youtube.calls).toContainEqual({
        method: 'fetchInfo',
        videoId: VIDEO,
      });
    });

    it('IMP-05 imports only video v of a watch link with a playlist', async () => {
      const a = await signedInUser(app);

      const response = await a.api
        .post('/tracks/import')
        .send({ url: `${WATCH_URL}&list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI` })
        .expect(HttpStatus.ACCEPTED);
      await settled(a.api, response.body.id);

      expect(await prisma.track.count()).toBe(1);
      expect(new Set(youtube.calls.map((call) => call.videoId))).toEqual(
        new Set([VIDEO]),
      );
    });

    it.each([
      ['no url', {}],
      ['a url that is not a string', { url: 42 }],
      ['another host', { url: `https://vimeo.com/watch?v=${VIDEO}` }],
      [
        'an internal address',
        { url: `http://localhost:9000/watch?v=${VIDEO}` },
      ],
      [
        'a playlist',
        {
          url: 'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
        },
      ],
      ['a channel', { url: 'https://www.youtube.com/@LofiGirl' }],
      ['the home page', { url: 'https://www.youtube.com/' }],
    ])(
      'IMP-06 N3 answers 400 for %s, creates no track and never calls YouTube',
      async (_name, body) => {
        const a = await signedInUser(app);

        const response = await a.api
          .post('/tracks/import')
          .send(body)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.message).toBe('Invalid YouTube URL.');
        expect(await prisma.track.count()).toBe(0);
        expect(youtube.calls).toEqual([]);
      },
    );

    it('IMP-06 answers 400 for a request with no body', async () => {
      const a = await signedInUser(app);

      const response = await a.api
        .post('/tracks/import')
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.message).toBe('Invalid YouTube URL.');
      expect(youtube.calls).toEqual([]);
    });

    it('IMP-07 answers 403 email_unverified to a user whose email is not verified', async () => {
      const { accessToken } = await signUp(app);

      const response = await request(app.getHttpServer())
        .post('/tracks/import')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ url: WATCH_URL })
        .expect(HttpStatus.FORBIDDEN);

      expect(response.body.errorCode).toBe('email_unverified');
      expect(await prisma.track.count()).toBe(0);
      expect(youtube.calls).toEqual([]);
    });

    it('IMP-07 answers 401 without an access token', async () => {
      await request(app.getHttpServer())
        .post('/tracks/import')
        .send({ url: WATCH_URL })
        .expect(HttpStatus.UNAUTHORIZED);

      expect(await prisma.track.count()).toBe(0);
      expect(youtube.calls).toEqual([]);
    });
  });

  describe('title and artist', () => {
    it('IMP-12 answers the 202 with the provisional title and artist when both are omitted', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });

      const response = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      expect(response.body.title).toBe(`YouTube ${VIDEO}`);
      expect(response.body.artist).toBe('YouTube');
    });

    it('IMP-12 gives only the omitted field its provisional value', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });

      const response = await startImport(a.api, { title: 'My zoo' }).expect(
        HttpStatus.ACCEPTED,
      );

      expect(response.body.title).toBe('My zoo');
      expect(response.body.artist).toBe('YouTube');
    });

    it('IMP-04 replaces the omitted fields with the video’s title and channel once its metadata arrives', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, {
        hold: true,
        info: { title: '  Me at the zoo  ', channel: ' jawed ' },
      });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      // Still importing (held before the audio), with the metadata already applied.
      await vi.waitFor(async () => {
        const detail = await a.api.get(`/tracks/${started.body.id}`);
        expect(detail.body).toEqual(
          expect.objectContaining({
            status: 'importing',
            title: 'Me at the zoo',
            artist: 'jawed',
          }),
        );
      });
      youtube.release(VIDEO);
      const track = await settled(a.api, started.body.id);
      expect(track.status).toBe('ready');
      expect(track.title).toBe('Me at the zoo');
      expect(track.artist).toBe('jawed');
    });

    it('IMP-04 cuts the video’s title to 200 characters', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { info: { title: 'T'.repeat(300) } });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const track = await settled(a.api, started.body.id);

      expect(track.title).toBe('T'.repeat(200));
    });

    it('IMP-04 keeps the provisional values when the video’s are blank', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { info: { title: '   ', channel: '' } });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const track = await settled(a.api, started.body.id);

      expect(track.title).toBe(`YouTube ${VIDEO}`);
      expect(track.artist).toBe('YouTube');
    });

    it('IMP-04 IMP-03 never replaces a title or artist the user sent', async () => {
      const a = await signedInUser(app);
      const started = await startImport(a.api, {
        title: 'My zoo',
        artist: 'Me',
      }).expect(HttpStatus.ACCEPTED);

      const track = await settled(a.api, started.body.id);

      expect(track.status).toBe('ready');
      expect(track.title).toBe('My zoo');
      expect(track.artist).toBe('Me');
    });

    it('IMP-04 replaces only the omitted field', async () => {
      const a = await signedInUser(app);
      const started = await startImport(a.api, { artist: 'Me' }).expect(
        HttpStatus.ACCEPTED,
      );

      const track = await settled(a.api, started.body.id);

      expect(track.title).toBe('Me at the zoo');
      expect(track.artist).toBe('Me');
    });

    it.each([
      ['a blank title', { title: '  ' }, 'title and artist are required.'],
      ['a null artist', { artist: null }, 'title and artist are required.'],
      [
        'a title over 200 characters',
        { title: 'a'.repeat(201) },
        'title and artist must be single strings of at most 200 characters.',
      ],
      [
        'an artist that is not a string',
        { artist: 7 },
        'title and artist must be single strings of at most 200 characters.',
      ],
    ])(
      'IMP-03 answers 400 for %s before contacting YouTube',
      async (_name, fields, message) => {
        const a = await signedInUser(app);

        const response = await startImport(a.api, fields).expect(
          HttpStatus.BAD_REQUEST,
        );

        expect(response.body.message).toBe(message);
        expect(await prisma.track.count()).toBe(0);
        expect(youtube.calls).toEqual([]);
      },
    );
  });

  describe('duplicates and limits', () => {
    const OTHER_VIDEOS = [
      'aaaaaaaaaa1',
      'aaaaaaaaaa2',
      'aaaaaaaaaa3',
      'aaaaaaaaaa4',
    ];
    const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

    it('IMP-08 answers 409 while the same video is still importing, and creates no track', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      await startImport(a.api).expect(HttpStatus.ACCEPTED);

      const response = await a.api
        .post('/tracks/import')
        .send({ url: `https://youtu.be/${VIDEO}` })
        .expect(HttpStatus.CONFLICT);

      expect(response.body.message).toBe('Track already imported.');
      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        1,
      );
    });

    it('IMP-08 answers 409 when the same video is already ready', async () => {
      const a = await signedInUser(app);
      const first = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await settled(a.api, first.body.id);

      const response = await startImport(a.api).expect(HttpStatus.CONFLICT);

      expect(response.body.message).toBe('Track already imported.');
      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        1,
      );
    });

    it('IMP-08 lets only one of two simultaneous requests for the same video through', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });

      const statuses = (
        await Promise.all([startImport(a.api), startImport(a.api)])
      ).map((response) => response.status);

      expect(statuses.sort((x, y) => x - y)).toEqual([
        HttpStatus.ACCEPTED,
        HttpStatus.CONFLICT,
      ]);
      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        1,
      );
    });

    it('IMP-09 accepts the video again when the earlier import failed', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { mp3Error: new Error('boom') });
      const first = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      expect((await settled(a.api, first.body.id)).status).toBe('failed');
      youtube.script(VIDEO, {});

      const again = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      expect((await settled(a.api, again.body.id)).status).toBe('ready');
    });

    it('IMP-09 accepts the video again after its track was deleted', async () => {
      const a = await signedInUser(app);
      const first = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await settled(a.api, first.body.id);
      await a.api
        .delete(`/tracks/${first.body.id}`)
        .expect(HttpStatus.NO_CONTENT);

      await startImport(a.api).expect(HttpStatus.ACCEPTED);
    });

    it('IMP-10 N1 accepts a video another user already has, and shows nothing of theirs', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      const theirs = await startImport(b.api).expect(HttpStatus.ACCEPTED);
      await settled(b.api, theirs.body.id);

      const mine = await startImport(a.api).expect(HttpStatus.ACCEPTED);

      expect(mine.body.id).not.toBe(theirs.body.id);
      const list = await a.api.get('/tracks').expect(HttpStatus.OK);
      expect(list.body.items.map((t: { id: string }) => t.id)).toEqual([
        mine.body.id,
      ]);
      expect(list.body.total).toBe(1);
      const row = await prisma.track.findUnique({
        where: { id: mine.body.id },
      });
      expect(row?.userId).toBe(a.user.id);
    });

    it('IMP-11 answers 429 to a 4th import while 3 are in progress, and creates no track', async () => {
      const a = await signedInUser(app);
      for (const id of OTHER_VIDEOS.slice(0, 3)) {
        youtube.script(id, { hold: true });
        await a.api
          .post('/tracks/import')
          .send({ url: watch(id) })
          .expect(HttpStatus.ACCEPTED);
      }

      const response = await a.api
        .post('/tracks/import')
        .send({ url: watch(OTHER_VIDEOS[3]) })
        .expect(HttpStatus.TOO_MANY_REQUESTS);

      expect(response.body.message).toBe('Too many imports in progress.');
      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        3,
      );
    });

    it('IMP-11 counts only the user’s own imports in progress', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      for (const id of OTHER_VIDEOS.slice(0, 3)) {
        youtube.script(id, { hold: true });
        await b.api
          .post('/tracks/import')
          .send({ url: watch(id) })
          .expect(HttpStatus.ACCEPTED);
      }

      await a.api
        .post('/tracks/import')
        .send({ url: watch(OTHER_VIDEOS[3]) })
        .expect(HttpStatus.ACCEPTED);
    });

    it('IMP-11 lets exactly 3 of 4 simultaneous imports through', async () => {
      const a = await signedInUser(app);
      for (const id of OTHER_VIDEOS) {
        youtube.script(id, { hold: true });
      }

      const statuses = (
        await Promise.all(
          OTHER_VIDEOS.map((id) =>
            a.api.post('/tracks/import').send({ url: watch(id) }),
          ),
        )
      ).map((response) => response.status);

      expect(statuses.filter((s) => s === HttpStatus.ACCEPTED)).toHaveLength(3);
      expect(
        statuses.filter((s) => s === HttpStatus.TOO_MANY_REQUESTS),
      ).toHaveLength(1);
      expect(
        await prisma.track.count({
          where: { userId: a.user.id, status: 'importing' },
        }),
      ).toBe(3);
    });
  });

  describe('failures', () => {
    const ID3 = Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1');

    async function failedTrack(
      video: Parameters<FakeYoutubeSource['script']>[1],
    ) {
      const a = await signedInUser(app);
      youtube.script(VIDEO, video);
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      return settled(a.api, started.body.id);
    }

    it('STAT-04 fails a video too long for 50 MB as too_large before downloading it', async () => {
      // 60 minutes of 128 kbit/s MP3 is 57.6 MB.
      const track = await failedTrack({ info: { durationSeconds: 3600 } });

      expect(track.status).toBe('failed');
      expect(track.failureReason).toBe('too_large');
      expect(youtube.calls.map((call) => call.method)).toEqual(['fetchInfo']);
      expect(disk.keys()).toEqual([]);
    });

    it('STAT-04 fails an MP3 that turns out over 50 MB as too_large and leaves no file', async () => {
      const bytes = Buffer.concat([
        ID3,
        Buffer.alloc(50 * 1024 * 1024 - ID3.length + 1),
      ]);

      const track = await failedTrack({ bytes });

      expect(track.status).toBe('failed');
      expect(track.failureReason).toBe('too_large');
      expect(disk.keys()).toEqual([]);
    });

    it.each([
      [
        'YouTube cannot be reached',
        {
          infoError: new YoutubeSourceException(
            'ERROR: Unable to download webpage',
          ),
        },
      ],
      [
        'the download fails',
        { mp3Error: new YoutubeSourceException('ffmpeg failed') },
      ],
      [
        'the source throws something unexpected',
        { mp3Error: new Error('EPIPE') },
      ],
      [
        'the bytes are not an MP3',
        { bytes: fs.readFileSync('./test/fixtures/sample.jpg') },
      ],
      [
        'the MP3 has no readable duration',
        { bytes: fs.readFileSync('./test/fixtures/no-duration.mp3') },
      ],
    ])(
      'STAT-05 fails the import as source_error when %s, and leaves no file',
      async (_name, video) => {
        const track = await failedTrack(video);

        expect(track.status).toBe('failed');
        expect(track.failureReason).toBe('source_error');
        expect(track.audio).toBeNull();
        expect(disk.keys()).toEqual([]);
      },
    );

    it('STAT-05 the sweep fails an import left importing for over 11 minutes, and deletes its file', async () => {
      const a = await signedInUser(app);
      const key = `audio/${randomUUID()}.mp3`;
      await disk.put(key, SHORT_MP3_BYTES, { contentType: 'audio/mpeg' });
      const now = Date.now();
      const stale = await prisma.track.create({
        data: {
          id: randomUUID(),
          userId: a.user.id,
          title: 'Stale',
          artist: 'YouTube',
          status: 'importing',
          sourceVideoId: VIDEO,
          pendingAudioKey: key,
          createdAt: new Date(now - 12 * 60_000),
        },
      });
      const recent = await prisma.track.create({
        data: {
          id: randomUUID(),
          userId: a.user.id,
          title: 'Recent',
          artist: 'YouTube',
          status: 'importing',
          sourceVideoId: 'aaaaaaaaaa1',
          createdAt: new Date(now - 2 * 60_000),
        },
      });

      await module.get(YoutubeImportService).sweepStaleImports();

      const staleRow = await prisma.track.findUnique({
        where: { id: stale.id },
      });
      expect(staleRow).toEqual(
        expect.objectContaining({
          status: 'failed',
          failureReason: 'source_error',
          pendingAudioKey: null,
        }),
      );
      expect(disk.keys()).toEqual([]);
      const recentRow = await prisma.track.findUnique({
        where: { id: recent.id },
      });
      expect(recentRow?.status).toBe('importing');
    });

    it.each([
      ['a private video', { info: { unavailable: true } }],
      ['a live stream', { info: { isLive: true, durationSeconds: null } }],
      [
        'a removed video',
        {
          infoError: new YoutubeVideoUnavailableException(
            'ERROR: This video is unavailable',
          ),
        },
      ],
      [
        'a video refused while downloading',
        {
          mp3Error: new YoutubeVideoUnavailableException(
            'ERROR: Sign in to confirm your age.',
          ),
        },
      ],
    ])(
      'STAT-03 ends %s failed with unavailable and no file',
      async (_name, video) => {
        const a = await signedInUser(app);
        youtube.script(VIDEO, video);
        const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

        const track = await settled(a.api, started.body.id);

        expect(track.status).toBe('failed');
        expect(track.failureReason).toBe('unavailable');
        expect(disk.keys()).toEqual([]);
      },
    );
  });

  describe('restart, links and listing', () => {
    it('STAT-06 fails every import still importing as interrupted when the app starts, and deletes its file', async () => {
      const a = await signedInUser(app);
      const key = `audio/${randomUUID()}.mp3`;
      await disk.put(key, SHORT_MP3_BYTES, { contentType: 'audio/mpeg' });
      const left = await prisma.track.create({
        data: {
          id: randomUUID(),
          userId: a.user.id,
          title: 'Left behind',
          artist: 'YouTube',
          status: 'importing',
          sourceVideoId: VIDEO,
          pendingAudioKey: key,
        },
      });
      const ready = await a.api
        .post('/tracks')
        .attach('audio', SHORT_MP3, { contentType: 'audio/mpeg' })
        .field('title', 'Kept')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);

      // A second start of the app, on the same database and storage.
      const restarted = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(STORAGE_MODULE_OPTIONS)
        .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
        .overrideProvider(MailTransport)
        .useValue(new InMemoryMailTransport())
        .overrideProvider(YoutubeSource)
        .useValue(new FakeYoutubeSource())
        .compile();
      const restartedApp = restarted.createNestApplication();
      await restartedApp.init();
      await restartedApp.close();

      const detail = await a.api
        .get(`/tracks/${left.id}`)
        .expect(HttpStatus.OK);
      expect(detail.body.status).toBe('failed');
      expect(detail.body.failureReason).toBe('interrupted');
      expect(disk.keys()).not.toContain(key);
      const kept = await a.api
        .get(`/tracks/${ready.body.id}`)
        .expect(HttpStatus.OK);
      expect(kept.body.status).toBe('ready');
      expect(disk.keys()).toHaveLength(1);
    });

    it.each(['stream-url', 'download-url'])(
      'STAT-07 answers %s with 409 while the track is importing',
      async (route) => {
        const a = await signedInUser(app);
        youtube.script(VIDEO, { hold: true });
        const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);

        const response = await a.api
          .get(`/tracks/${started.body.id}/${route}`)
          .expect(HttpStatus.CONFLICT);

        expect(response.body.message).toBe('Track is not ready.');
        expect(response.body).not.toHaveProperty('url');
      },
    );

    it.each(['stream-url', 'download-url'])(
      'STAT-07 answers %s with 409 when the import failed',
      async (route) => {
        const a = await signedInUser(app);
        youtube.script(VIDEO, { mp3Error: new Error('boom') });
        const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);
        await settled(a.api, started.body.id);

        const response = await a.api
          .get(`/tracks/${started.body.id}/${route}`)
          .expect(HttpStatus.CONFLICT);

        expect(response.body.message).toBe('Track is not ready.');
      },
    );

    it('STAT-07 still answers 404 for another user’s importing track', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const theirs = await startImport(b.api).expect(HttpStatus.ACCEPTED);

      const response = await a.api
        .get(`/tracks/${theirs.body.id}/stream-url`)
        .expect(HttpStatus.NOT_FOUND);

      expect(response.body.message).toBe('Track not found.');
    });

    it('STAT-08 lists importing and failed tracks with the ready ones, newest first, in the total', async () => {
      const a = await signedInUser(app);
      const uploaded = await a.api
        .post('/tracks')
        .attach('audio', SHORT_MP3, { contentType: 'audio/mpeg' })
        .field('title', 'Uploaded')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);
      youtube.script('aaaaaaaaaa1', { mp3Error: new Error('boom') });
      const failed = await a.api
        .post('/tracks/import')
        .send({ url: 'https://youtu.be/aaaaaaaaaa1' })
        .expect(HttpStatus.ACCEPTED);
      await settled(a.api, failed.body.id);
      youtube.script('aaaaaaaaaa2', { hold: true });
      const importing = await a.api
        .post('/tracks/import')
        .send({ url: 'https://youtu.be/aaaaaaaaaa2' })
        .expect(HttpStatus.ACCEPTED);

      const list = await a.api.get('/tracks').expect(HttpStatus.OK);

      expect(list.body.total).toBe(3);
      expect(
        list.body.items.map((t: { id: string; status: string }) => [
          t.id,
          t.status,
        ]),
      ).toEqual([
        [importing.body.id, 'importing'],
        [failed.body.id, 'failed'],
        [uploaded.body.id, 'ready'],
      ]);
    });
  });

  describe('deleting while it imports', () => {
    /** Waits until no import job of this app is running. */
    async function jobsDone() {
      const jobs = (
        module.get(YoutubeImportService) as unknown as {
          jobs: Map<string, unknown>;
        }
      ).jobs;
      await vi.waitFor(() => expect(jobs.size).toBe(0), {
        timeout: 5000,
        interval: 20,
      });
    }

    it('DEL-01 N2 answers 204, and the cancelled import leaves no track and no file', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await vi.waitFor(() => expect(youtube.isHeld(VIDEO)).toBe(true));

      await a.api
        .delete(`/tracks/${started.body.id}`)
        .expect(HttpStatus.NO_CONTENT);
      youtube.release(VIDEO);
      await jobsDone();

      await a.api
        .get(`/tracks/${started.body.id}`)
        .expect(HttpStatus.NOT_FOUND);
      expect(await prisma.track.count()).toBe(0);
      expect(await prisma.audio.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('DEL-01 N2 an import that finishes after its track was deleted creates no track and deletes its file', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await vi.waitFor(() => expect(youtube.isHeld(VIDEO)).toBe(true));

      // Gone without the cancel (as from another process): the job runs to its end.
      await prisma.track.delete({ where: { id: started.body.id } });
      youtube.release(VIDEO);
      await jobsDone();

      expect(await prisma.track.count()).toBe(0);
      expect(await prisma.audio.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('DEL-02 N2 deleting the account while it imports leaves no track and no file', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      const started = await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await vi.waitFor(() => expect(youtube.isHeld(VIDEO)).toBe(true));

      await a.api
        .delete('/me')
        .send({ password: TEST_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);
      youtube.release(VIDEO);
      await jobsDone();

      expect(await prisma.track.count({ where: { id: started.body.id } })).toBe(
        0,
      );
      expect(await prisma.audio.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('DEL-02 N2 an import that finishes after its account was deleted creates no track and deletes its file', async () => {
      const a = await signedInUser(app);
      youtube.script(VIDEO, { hold: true });
      await startImport(a.api).expect(HttpStatus.ACCEPTED);
      await vi.waitFor(() => expect(youtube.isHeld(VIDEO)).toBe(true));

      // Gone without the cancel: the job runs to its end.
      await module.get(UserRepository).delete(a.user.id);
      youtube.release(VIDEO);
      await jobsDone();

      expect(await prisma.track.count()).toBe(0);
      expect(await prisma.audio.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });

    it('DEL-01 deleting a track whose file is still being written also deletes that file', async () => {
      const a = await signedInUser(app);
      const key = `audio/${randomUUID()}.mp3`;
      await disk.put(key, SHORT_MP3_BYTES, { contentType: 'audio/mpeg' });
      const track = await prisma.track.create({
        data: {
          id: randomUUID(),
          userId: a.user.id,
          title: 'Half written',
          artist: 'YouTube',
          status: 'importing',
          sourceVideoId: VIDEO,
          pendingAudioKey: key,
        },
      });

      await a.api.delete(`/tracks/${track.id}`).expect(HttpStatus.NO_CONTENT);

      expect(disk.keys()).toEqual([]);
    });
  });
});

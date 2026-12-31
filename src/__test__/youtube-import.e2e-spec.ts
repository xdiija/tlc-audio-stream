import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { signedInUser, signUp } from '@src/__test__/support/auth.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import {
  FakeYoutubeSource,
  SHORT_MP3_BYTES,
} from '@src/__test__/support/youtube.js';
import { AppModule } from '@src/app.module.js';
import { detectMp3 } from '@src/core/entity/mp3.js';
import { YoutubeSource } from '@src/core/port/youtube-source.js';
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
});

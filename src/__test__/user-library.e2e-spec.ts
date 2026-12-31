import { HttpStatus, INestApplication, Logger } from '@nestjs/common';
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
import { Prisma } from '@prisma/client';
import { AppModule } from '@src/app.module.js';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { TrackEntity } from '@src/core/entity/track.entity.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { AudioMetadataService } from '@src/persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { createHmac, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import request from 'supertest';

const SHORT_MP3 = './test/fixtures/short.mp3';
const SHORT_MP3_BYTES = fs.readFileSync(SHORT_MP3);
const HOUR = 60 * 60 * 1000;
const MIGRATIONS = path.join(import.meta.dirname, '../../database/migrations');
/** A signed link as `MediaLinkSigner` builds it under the tests' `API_URL`. */
const MEDIA_LINK = /^http:\/\/api\.test\/media\/[\w-]+\.[\w-]{43}$/;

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

describe('User library (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prisma: PrismaService;
  let trackRepository: TrackRepository;
  const disk = new InMemoryDisk();
  const throttlerStorage = new ResettableThrottlerStorage();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
      .overrideProvider(getStorageToken())
      .useValue(throttlerStorage)
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();
    app = module.createNestApplication();
    await app.init();
    prisma = module.get(PrismaService);
    trackRepository = module.get(TrackRepository);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    throttlerStorage.reset();
    await trackRepository.clear();
    await module.get(UserRepository).clear();
    disk.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  function upload(
    api: Awaited<ReturnType<typeof signedInUser>>['api'],
    fields: Record<string, string> = {},
  ) {
    let req = api
      .post('/tracks')
      .attach('audio', SHORT_MP3, { contentType: 'audio/mpeg' })
      .field('title', 'Silence')
      .field('artist', 'Nobody');
    for (const [name, value] of Object.entries(fields)) {
      req = req.field(name, value);
    }
    return req;
  }

  /** A track saved straight through the repository, with its files on the disk. */
  async function savedTrack(
    ownerId: string,
    title: string,
    { artist = 'Nobody' } = {},
  ): Promise<TrackEntity> {
    const audioKey = `audio/${randomUUID()}.mp3`;
    await disk.put(audioKey, fs.readFileSync(SHORT_MP3), {
      contentType: 'audio/mpeg',
    });
    const track = TrackEntity.createNew({
      ownerId,
      title,
      artist,
      audio: AudioEntity.createNew({
        url: audioKey,
        sizeInKb: 17,
        duration: 1,
      }),
    });
    return trackRepository.create(track);
  }

  describe('ownership', () => {
    it('OWN-01 saves an upload as the signed-in user’s track', async () => {
      const a = await signedInUser(app);

      const response = await upload(a.api).expect(HttpStatus.CREATED);

      const row = await prisma.track.findUnique({
        where: { id: response.body.id },
      });
      expect(row?.userId).toBe(a.user.id);
    });

    it('OWN-01 ignores a user id sent in the upload form', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);

      const response = await upload(a.api, {
        userId: b.user.id,
        ownerId: b.user.id,
      }).expect(HttpStatus.CREATED);

      const row = await prisma.track.findUnique({
        where: { id: response.body.id },
      });
      expect(row?.userId).toBe(a.user.id);
      const listed = await b.api.get('/tracks').expect(HttpStatus.OK);
      expect(listed.body.total).toBe(0);
    });

    it('OWN-02 the migration deletes every ownerless track with its audio and cover rows', async () => {
      const schema = `own02_${randomUUID().replace(/-/g, '')}`;
      const folders = fs
        .readdirSync(MIGRATIONS)
        .filter((name) => /^\d/.test(name))
        .sort();
      const before = folders.slice(
        0,
        folders.findIndex((name) => name.endsWith('_user_library')),
      );
      const statements = (folder: string) =>
        fs
          .readFileSync(path.join(MIGRATIONS, folder, 'migration.sql'), 'utf8')
          .split(/;\s*\n/)
          .map((sql) => sql.trim())
          .filter((sql) => sql.replace(/--.*$/gm, '').trim() !== '');
      try {
        const counts = await prisma.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
            await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
            for (const folder of before) {
              for (const sql of statements(folder)) {
                await tx.$executeRawUnsafe(sql);
              }
            }
            const trackId = randomUUID();
            await tx.$executeRawUnsafe(
              `INSERT INTO "Track" (id, title, artist) VALUES ('${trackId}', 'Old', 'Nobody')`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "Audio" (id, url, "sizeInKb", duration, "trackId") VALUES ('${randomUUID()}', 'audio/old.mp3', 1, 1, '${trackId}')`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "Cover" (id, url, "trackId") VALUES ('${randomUUID()}', 'covers/old.jpg', '${trackId}')`,
            );
            for (const sql of statements(
              folders.find((name) => name.endsWith('_user_library'))!,
            )) {
              await tx.$executeRawUnsafe(sql);
            }
            const [row] = await tx.$queryRawUnsafe<
              { tracks: bigint; audios: bigint; covers: bigint }[]
            >(
              `SELECT (SELECT count(*) FROM "Track") AS tracks, (SELECT count(*) FROM "Audio") AS audios, (SELECT count(*) FROM "Cover") AS covers`,
            );
            return row;
          },
          { timeout: 30_000 },
        );

        expect(counts).toEqual({ tracks: 0n, audios: 0n, covers: 0n });
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
        );
      }
    });

    it('NOCOV-03 the drop_covers migration drops the Cover table and keeps every track and audio row unchanged', async () => {
      const schema = `nocov03_${randomUUID().replace(/-/g, '')}`;
      const folders = fs
        .readdirSync(MIGRATIONS)
        .filter((name) => /^\d/.test(name))
        .sort();
      const dropIndex = folders.findIndex((name) =>
        name.endsWith('_drop_covers'),
      );
      const statements = (folder: string) =>
        fs
          .readFileSync(path.join(MIGRATIONS, folder, 'migration.sql'), 'utf8')
          .split(/;\s*\n/)
          .map((sql) => sql.trim())
          .filter((sql) => sql.replace(/--.*$/gm, '').trim() !== '');
      const userId = randomUUID();
      const trackId = randomUUID();
      const audioId = randomUUID();
      const rowsOf = async (tx: Prisma.TransactionClient) => ({
        tracks: await tx.$queryRawUnsafe(
          `SELECT id, title, artist, "userId", "createdAt", "updatedAt" FROM "Track" ORDER BY id`,
        ),
        audios: await tx.$queryRawUnsafe(
          `SELECT id, url, "sizeInKb", duration, "trackId", "createdAt", "updatedAt" FROM "Audio" ORDER BY id`,
        ),
      });
      try {
        const result = await prisma.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
            await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
            for (const folder of folders.slice(0, dropIndex)) {
              for (const sql of statements(folder)) {
                await tx.$executeRawUnsafe(sql);
              }
            }
            await tx.$executeRawUnsafe(
              `INSERT INTO "User" (id, email, name, "passwordHash") VALUES ('${userId}', 'old@example.com', 'Old', 'x')`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "Track" (id, title, artist, "userId") VALUES ('${trackId}', 'Old', 'Nobody', '${userId}')`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "Audio" (id, url, "sizeInKb", duration, "trackId") VALUES ('${audioId}', 'audio/old.mp3', 17, 26, '${trackId}')`,
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "Cover" (id, url, "trackId") VALUES ('${randomUUID()}', 'covers/old.jpg', '${trackId}')`,
            );
            const before = await rowsOf(tx);
            for (const sql of statements(folders[dropIndex])) {
              await tx.$executeRawUnsafe(sql);
            }
            const after = await rowsOf(tx);
            const [{ cover }] = await tx.$queryRawUnsafe<
              { cover: string | null }[]
            >(`SELECT to_regclass('"${schema}"."Cover"')::text AS cover`);
            return { before, after, cover };
          },
          { timeout: 30_000 },
        );

        expect(result.after).toEqual(result.before);
        expect(result.after.tracks).toEqual([
          expect.objectContaining({ id: trackId, title: 'Old', userId }),
        ]);
        expect(result.after.audios).toEqual([
          expect.objectContaining({
            id: audioId,
            url: 'audio/old.mp3',
            sizeInKb: 17,
            duration: 26,
          }),
        ]);
        expect(result.cover).toBeNull();
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
        );
      }
    });

    it('OWN-02 refuses to store a track without an owner', async () => {
      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO "Track" (id, title, artist) VALUES ('${randomUUID()}', 'No owner', 'Nobody')`,
        ),
      ).rejects.toThrow(/23502/); // not_null_violation
      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO "Track" (id, title, artist, "userId") VALUES ('${randomUUID()}', 'Ghost owner', 'Nobody', '${randomUUID()}')`,
        ),
      ).rejects.toThrow(/23503/); // foreign_key_violation
    });
  });

  describe('GET /tracks', () => {
    it('LIB-01 lists only the user’s tracks, newest first, ties by id, with the total', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      // Signed in at the first upload's time, and every step within the token's 15 minutes.
      vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      const oldest = await savedTrack(a.user.id, 'Oldest');
      vi.setSystemTime(new Date('2026-01-01T10:05:00Z'));
      const tieOne = await savedTrack(a.user.id, 'Tie one');
      const tieTwo = await savedTrack(a.user.id, 'Tie two');
      vi.setSystemTime(new Date('2026-01-01T10:10:00Z'));
      const newest = await savedTrack(a.user.id, 'Newest');
      await savedTrack(b.user.id, 'Not mine');
      const ties = [tieOne, tieTwo]
        .map((track) => track.getId())
        .sort()
        .reverse();

      const response = await a.api.get('/tracks').expect(HttpStatus.OK);

      expect(response.body.total).toBe(4);
      expect(
        response.body.items.map((item: { id: string }) => item.id),
      ).toEqual([newest.getId(), ...ties, oldest.getId()]);
    });

    it('LIB-02 uses page 1 and limit 20 when none is sent', async () => {
      const a = await signedInUser(app);
      for (let i = 0; i < 21; i++) {
        await savedTrack(a.user.id, `Track ${i}`);
      }

      const response = await a.api.get('/tracks').expect(HttpStatus.OK);

      expect(response.body.page).toBe(1);
      expect(response.body.limit).toBe(20);
      expect(response.body.total).toBe(21);
      expect(response.body.items).toHaveLength(20);
    });

    it('RESP-01 NOCOV-01 answers each listed track as { id, title, artist, duration, audio: { id, sizeInKb }, createdAt, updatedAt }, with no cover', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');

      const response = await a.api.get('/tracks').expect(HttpStatus.OK);

      expect(response.body.items).toEqual([
        {
          id: track.getId(),
          title: 'Mine',
          artist: 'Nobody',
          duration: 1,
          audio: { id: track.getAudio().getId(), sizeInKb: 17 },
          status: 'ready',
          failureReason: null,
          createdAt: track.getCreatedAt().toISOString(),
          updatedAt: track.getUpdatedAt().toISOString(),
        },
      ]);
    });

    it('RESP-01 NOCOV-01 answers the upload in the same shape, with no cover', async () => {
      const a = await signedInUser(app);

      const response = await upload(a.api).expect(HttpStatus.CREATED);

      expect(response.body).toEqual({
        id: expect.any(String),
        title: 'Silence',
        artist: 'Nobody',
        duration: 1,
        audio: { id: expect.any(String), sizeInKb: 17 },
        status: 'ready',
        failureReason: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });
  });

  /** The path of a signed link, requested with no Authorization header. */
  function follow(url: string) {
    const parsed = new URL(url);
    expect(parsed.origin).toBe('http://api.test');
    return request(app.getHttpServer())
      .get(parsed.pathname)
      .buffer(true)
      .parse(binary);
  }

  describe('signed links', () => {
    it('LINK-01 answers stream-url with an absolute link under API_URL that expires 1 hour later', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-03-01T08:00:00.000Z'));
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');

      const response = await a.api
        .get(`/tracks/${track.getId()}/stream-url`)
        .expect(HttpStatus.OK);

      expect(response.body).toEqual({
        url: expect.stringMatching(MEDIA_LINK),
        expiresAt: '2026-03-01T09:00:00.000Z',
      });
    });

    it('LINK-02 plays the whole MP3 inline from a stream link with no Authorization header', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const { url } = (
        await a.api.get(`/tracks/${track.getId()}/stream-url`).expect(200)
      ).body;

      const response = await follow(url).expect(HttpStatus.OK);

      expect(response.headers['content-type']).toBe('audio/mpeg');
      expect(response.headers['content-disposition']).toMatch(/^inline/);
      expect(Buffer.compare(response.body, SHORT_MP3_BYTES)).toBe(0);
    });

    it('LINK-03 answers a Range request on a stream link with 206 and the requested bytes', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const { url } = (
        await a.api.get(`/tracks/${track.getId()}/stream-url`).expect(200)
      ).body;

      const response = await follow(url)
        .set('Range', 'bytes=100-199')
        .expect(HttpStatus.PARTIAL_CONTENT);

      expect(response.headers['content-range']).toBe(
        `bytes 100-199/${SHORT_MP3_BYTES.length}`,
      );
      expect(
        Buffer.compare(response.body, SHORT_MP3_BYTES.subarray(100, 200)),
      ).toBe(0);
    });

    it('NOCOV-05 answers 403 "Invalid or expired link." to an unexpired, validly signed cover link, and sends no file', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      // A cover link as MediaLinkSigner built it before remove-covers: kind 'c'.
      const payload = Buffer.from(
        JSON.stringify({ t: track.getId(), k: 'c', e: Date.now() + HOUR }),
      ).toString('base64url');
      const signature = createHmac(
        'sha256',
        'test-media-link-secret-at-least-32-characters',
      )
        .update(payload)
        .digest('base64url');

      const response = await request(app.getHttpServer())
        .get(`/media/${payload}.${signature}`)
        .expect(HttpStatus.FORBIDDEN);

      expect(response.body).toEqual({
        message: 'Invalid or expired link.',
        error: 'Forbidden',
        statusCode: 403,
      });
      expect(response.headers['content-type']).toMatch(/^application\/json/);
    });

    it('LINK-07 answers 403 "Invalid or expired link." more than 1 hour after the link was issued', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const start = new Date('2026-03-01T08:00:00.000Z').getTime();
      vi.setSystemTime(start);
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const { url } = (
        await a.api.get(`/tracks/${track.getId()}/stream-url`).expect(200)
      ).body;

      vi.setSystemTime(start + HOUR - 1);
      await follow(url).expect(HttpStatus.OK);
      vi.setSystemTime(start + HOUR + 1);
      const response = await request(app.getHttpServer())
        .get(new URL(url).pathname)
        .expect(HttpStatus.FORBIDDEN);

      expect(response.body).toEqual({
        message: 'Invalid or expired link.',
        error: 'Forbidden',
        statusCode: 403,
      });
    });

    it('LINK-07 answers 403 to a link with its signature, track or kind changed, and sends no file', async () => {
      const a = await signedInUser(app);
      const mine = await savedTrack(a.user.id, 'Mine');
      const other = await savedTrack(a.user.id, 'Other');
      const { url } = (
        await a.api.get(`/tracks/${mine.getId()}/stream-url`).expect(200)
      ).body;
      const [payload, signature] = new URL(url).pathname
        .replace('/media/', '')
        .split('.');
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
      const splice = (changed: object) =>
        `/media/${Buffer.from(JSON.stringify({ ...claims, ...changed })).toString('base64url')}.${signature}`;
      const lastChanged =
        signature.slice(0, -1) + (signature.at(-1) === 'A' ? 'B' : 'A');

      for (const path of [
        `/media/${payload}.${lastChanged}`,
        `/media/${payload}.${signature.slice(0, 10)}*${signature.slice(10)}`,
        splice({ t: other.getId() }),
        splice({ k: 'd' }),
        splice({ e: claims.e + HOUR }),
      ]) {
        const response = await request(app.getHttpServer())
          .get(path)
          .expect(HttpStatus.FORBIDDEN);
        expect(response.body.message).toBe('Invalid or expired link.');
        expect(response.headers['content-type']).toMatch(/^application\/json/);
      }
    });
  });

  describe('pagination, detail and access', () => {
    it.each([
      ['page=0', 'page must be an integer of at least 1.'],
      ['page=-1', 'page must be an integer of at least 1.'],
      ['page=1.5', 'page must be an integer of at least 1.'],
      ['page=abc', 'page must be an integer of at least 1.'],
      ['page=', 'page must be an integer of at least 1.'],
      ['page=1&page=2', 'page must be an integer of at least 1.'],
      ['limit=0', 'limit must be an integer from 1 to 100.'],
      ['limit=101', 'limit must be an integer from 1 to 100.'],
      ['limit=500', 'limit must be an integer from 1 to 100.'],
      ['limit=abc', 'limit must be an integer from 1 to 100.'],
      ['limit=2.5', 'limit must be an integer from 1 to 100.'],
    ])('LIB-03 answers 400 to %s', async (query, message) => {
      const a = await signedInUser(app);
      await savedTrack(a.user.id, 'Mine');

      const response = await a.api
        .get(`/tracks?${query}`)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.message).toBe(message);
      expect(response.body.items).toBeUndefined();
    });

    it('LIB-03 accepts limit=1 and limit=100, the bounds', async () => {
      const a = await signedInUser(app);
      await savedTrack(a.user.id, 'One');
      await savedTrack(a.user.id, 'Two');

      const one = await a.api.get('/tracks?limit=1').expect(HttpStatus.OK);
      const hundred = await a.api
        .get('/tracks?limit=100')
        .expect(HttpStatus.OK);

      expect(one.body.items).toHaveLength(1);
      expect(hundred.body.items).toHaveLength(2);
      expect(hundred.body.limit).toBe(100);
    });

    it('LIB-04 answers a page past the end with no items and the total', async () => {
      const a = await signedInUser(app);
      for (let i = 0; i < 3; i++) {
        await savedTrack(a.user.id, `Track ${i}`);
      }

      const second = await a.api
        .get('/tracks?page=2&limit=2')
        .expect(HttpStatus.OK);
      const past = await a.api
        .get('/tracks?page=3&limit=2')
        .expect(HttpStatus.OK);

      expect(second.body.items).toHaveLength(1);
      expect(past.body).toEqual({ items: [], page: 3, limit: 2, total: 3 });
    });

    it('LIB-04 answers a 20-digit page with no items and the total, not an error', async () => {
      const a = await signedInUser(app);
      await savedTrack(a.user.id, 'Mine');

      const response = await a.api
        .get('/tracks?page=12345678901234567890&limit=20')
        .expect(HttpStatus.OK);

      expect(response.body.items).toEqual([]);
      expect(response.body.total).toBe(1);
    });

    it('LIB-05 NOCOV-01 answers GET /tracks/:id with the user’s track, with no cover', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');

      const response = await a.api
        .get(`/tracks/${track.getId()}`)
        .expect(HttpStatus.OK);

      expect(response.body).toEqual({
        id: track.getId(),
        title: 'Mine',
        artist: 'Nobody',
        duration: 1,
        audio: { id: track.getAudio().getId(), sizeInKb: 17 },
        status: 'ready',
        failureReason: null,
        createdAt: track.getCreatedAt().toISOString(),
        updatedAt: track.getUpdatedAt().toISOString(),
      });
    });

    it('LIB-06 answers DELETE /tracks/:id for another user’s track exactly as for a missing one, and keeps it', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      const theirs = await savedTrack(b.user.id, 'Theirs');

      const foreign = await a.api
        .delete(`/tracks/${theirs.getId()}`)
        .expect(HttpStatus.NOT_FOUND);
      const missing = await a.api
        .delete(`/tracks/${randomUUID()}`)
        .expect(HttpStatus.NOT_FOUND);

      expect(foreign.body).toEqual({
        message: 'Track not found.',
        error: 'Not Found',
        statusCode: 404,
      });
      expect(missing.body).toEqual(foreign.body);
      expect(await trackRepository.findById(theirs.getId())).toBeDefined();
      expect(disk.keys()).toEqual([theirs.getAudio().getUrl()]);
    });

    it.each(['', '/stream-url', '/download-url'])(
      'LIB-06 answers GET /tracks/:id%s for another user’s track exactly as for a missing one',
      async (suffix) => {
        const a = await signedInUser(app);
        const b = await signedInUser(app);
        const theirs = await savedTrack(b.user.id, 'Theirs');

        const foreign = await a.api
          .get(`/tracks/${theirs.getId()}${suffix}`)
          .expect(HttpStatus.NOT_FOUND);
        const missing = await a.api
          .get(`/tracks/${randomUUID()}${suffix}`)
          .expect(HttpStatus.NOT_FOUND);

        expect(foreign.body).toEqual({
          message: 'Track not found.',
          error: 'Not Found',
          statusCode: 404,
        });
        expect(missing.body).toEqual(foreign.body);
      },
    );

    it.each([
      '/tracks',
      `/tracks/${randomUUID()}`,
      `/tracks/${randomUUID()}/stream-url`,
    ])(
      'LIB-07 answers GET %s with 403 email_unverified to an unverified user and 401 without a token',
      async (route) => {
        const { accessToken } = await signUp(app);

        const unverified = await request(app.getHttpServer())
          .get(route)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(HttpStatus.FORBIDDEN);
        await request(app.getHttpServer())
          .get(route)
          .expect(HttpStatus.UNAUTHORIZED);

        expect(unverified.body.errorCode).toBe('email_unverified');
      },
    );
  });

  describe('download', () => {
    it('LINK-04 downloads the MP3 as an attachment named "<artist> - <title>.mp3" from a 1-hour link', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-03-01T08:00:00.000Z'));
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Back: In Black', {
        artist: 'AC/DC Ação',
      });

      const link = await a.api
        .get(`/tracks/${track.getId()}/download-url`)
        .expect(HttpStatus.OK);
      const response = await follow(link.body.url).expect(HttpStatus.OK);

      expect(link.body).toEqual({
        url: expect.stringMatching(MEDIA_LINK),
        expiresAt: '2026-03-01T09:00:00.000Z',
      });
      expect(response.headers['content-type']).toBe('audio/mpeg');
      expect(response.headers['content-disposition']).toMatch(/^attachment;/);
      expect(response.headers['content-disposition']).toContain(
        `filename*=UTF-8''${encodeURIComponent('AC_DC Ação - Back_ In Black.mp3')}`,
      );
      expect(Buffer.compare(response.body, SHORT_MP3_BYTES)).toBe(0);
    });
  });

  describe('DELETE /tracks/:id', () => {
    it('DEL-01 answers 204, and the track is no longer listed or found, its files gone from storage', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const kept = await savedTrack(a.user.id, 'Kept');
      const keptKey = kept.getAudio().getUrl();

      await a.api
        .delete(`/tracks/${track.getId()}`)
        .expect(HttpStatus.NO_CONTENT);

      const listed = await a.api.get('/tracks').expect(HttpStatus.OK);
      expect(listed.body.items.map((item: { id: string }) => item.id)).toEqual([
        kept.getId(),
      ]);
      expect(listed.body.total).toBe(1);
      await a.api.get(`/tracks/${track.getId()}`).expect(HttpStatus.NOT_FOUND);
      expect(await trackRepository.findById(track.getId())).toBeUndefined();
      expect(disk.keys()).toEqual([keptKey]);
    });

    it('DEL-02 still deletes the track and answers 204 when storage fails, logging the keys left behind', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const keys = [track.getAudio().getUrl()];
      vi.spyOn(module.get(MediaStorageService), 'delete').mockRejectedValue(
        new Error('minio down'),
      );
      const logged = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await a.api
        .delete(`/tracks/${track.getId()}`)
        .expect(HttpStatus.NO_CONTENT);

      expect(await trackRepository.findById(track.getId())).toBeUndefined();
      expect(logged).toHaveBeenCalledWith(
        `Could not delete the files of a deleted track: ${keys.join(', ')}`,
        expect.stringContaining('minio down'),
      );
    });

    it('DEL-03 answers exactly one of two concurrent deletes of a track with 204 and the other with 404', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');

      const responses = await Promise.all([
        a.api.delete(`/tracks/${track.getId()}`),
        a.api.delete(`/tracks/${track.getId()}`),
      ]);

      expect(
        responses.map((response) => response.status).sort((x, y) => x - y),
      ).toEqual([HttpStatus.NO_CONTENT, HttpStatus.NOT_FOUND]);
      expect(disk.keys()).toEqual([]);
    });

    it('LINK-08 answers 404 to unexpired stream and download links of a deleted track', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const stream = await a.api
        .get(`/tracks/${track.getId()}/stream-url`)
        .expect(200);
      const download = await a.api
        .get(`/tracks/${track.getId()}/download-url`)
        .expect(200);
      const links = [stream.body.url, download.body.url];
      for (const url of links) {
        await follow(url).expect(HttpStatus.OK);
      }

      await a.api
        .delete(`/tracks/${track.getId()}`)
        .expect(HttpStatus.NO_CONTENT);

      for (const url of links) {
        const response = await request(app.getHttpServer())
          .get(new URL(url).pathname)
          .expect(HttpStatus.NOT_FOUND);
        expect(response.headers['content-type']).toMatch(/^application\/json/);
      }
    });

    it('LIB-07 answers DELETE /tracks/:id with 403 email_unverified to an unverified user and 401 without a token', async () => {
      const route = `/tracks/${randomUUID()}`;
      const { accessToken } = await signUp(app);

      const unverified = await request(app.getHttpServer())
        .delete(route)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.FORBIDDEN);
      await request(app.getHttpServer())
        .delete(route)
        .expect(HttpStatus.UNAUTHORIZED);

      expect(unverified.body.errorCode).toBe('email_unverified');
    });
  });

  describe('account deletion', () => {
    it('ACCDEL-01 deletes every track of the account and removes their files before answering 204', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      const first = await savedTrack(a.user.id, 'First');
      await savedTrack(a.user.id, 'Second');
      const theirs = await savedTrack(b.user.id, 'Theirs');
      const links = [
        (await a.api.get(`/tracks/${first.getId()}/stream-url`).expect(200))
          .body.url,
        (await a.api.get(`/tracks/${first.getId()}/download-url`).expect(200))
          .body.url,
      ];

      await a.api
        .delete('/me')
        .send({ password: TEST_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        0,
      );
      expect(await prisma.audio.count()).toBe(1);
      expect(disk.keys()).toEqual([theirs.getAudio().getUrl()]);
      for (const url of links) {
        await request(app.getHttpServer())
          .get(new URL(url).pathname)
          .expect(HttpStatus.NOT_FOUND);
      }
    });

    it('ACCDEL-02 still deletes the account and its tracks, answers 204 and logs the keys when storage fails', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const keys = [track.getAudio().getUrl()];
      vi.spyOn(module.get(MediaStorageService), 'delete').mockRejectedValue(
        new Error('minio down'),
      );
      const logged = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await a.api
        .delete('/me')
        .send({ password: TEST_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      expect(
        await prisma.user.findUnique({ where: { id: a.user.id } }),
      ).toBeNull();
      expect(await prisma.track.count({ where: { userId: a.user.id } })).toBe(
        0,
      );
      expect(logged).toHaveBeenCalledWith(
        `Could not delete the files of a deleted account: ${keys.join(', ')}`,
        expect.stringContaining('minio down'),
      );
    });

    it('OWN-03 saves no track and removes the uploaded files when the account is deleted during the upload', async () => {
      const a = await signedInUser(app);
      const metadata = module.get(AudioMetadataService);
      const readDuration = metadata.readDurationInSeconds.bind(metadata);
      // The account goes away after the guard let the request in and before the track is saved.
      vi.spyOn(metadata, 'readDurationInSeconds').mockImplementation(
        async (key) => {
          await module.get(UserRepository).delete(a.user.id);
          return readDuration(key);
        },
      );

      await upload(a.api).expect(HttpStatus.UNAUTHORIZED);

      expect(await prisma.track.count()).toBe(0);
      expect(disk.keys()).toEqual([]);
    });
  });

  describe('what is gone, what leaks, what is limited', () => {
    it('LINK-09 answers GET /stream/:audioId with 404, for a verified user too', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');

      await a.api
        .get(`/stream/${track.getAudio().getId()}`)
        .expect(HttpStatus.NOT_FOUND);
      await request(app.getHttpServer())
        .get(`/stream/${track.getAudio().getId()}`)
        .expect(HttpStatus.NOT_FOUND);
    });

    it('RESP-02 includes no storage key, MinIO endpoint, bucket or credential in any body or link', async () => {
      const a = await signedInUser(app);
      const uploaded = await upload(a.api).expect(HttpStatus.CREATED);
      const saved = await trackRepository.findById(uploaded.body.id);
      const keys = [saved!.getAudio().getUrl()];
      const bodies = [
        uploaded.text,
        (await a.api.get('/tracks').expect(200)).text,
        (await a.api.get(`/tracks/${uploaded.body.id}`).expect(200)).text,
        (await a.api.get(`/tracks/${uploaded.body.id}/stream-url`).expect(200))
          .text,
        (
          await a.api
            .get(`/tracks/${uploaded.body.id}/download-url`)
            .expect(200)
        ).text,
      ];
      // Each link's token, decoded, must not carry them either.
      const decodedTokens = bodies
        .flatMap((body) => body.match(/\/media\/[\w-]+/g) ?? [])
        .map((path) =>
          Buffer.from(path.replace('/media/', ''), 'base64url').toString(),
        );
      const forbidden = [
        ...keys,
        'audio/',
        'covers/',
        ...[
          'STORAGE_S3_ENDPOINT',
          'STORAGE_S3_BUCKET',
          'STORAGE_S3_ACCESS_KEY',
          'STORAGE_S3_SECRET_KEY',
        ]
          .map((name) => process.env[name])
          .filter((value): value is string => !!value),
        ':9000',
      ];

      // The stream and download links: no body carries a cover link any more (NOCOV-01).
      expect(decodedTokens.length).toBe(2);
      for (const text of [...bodies, ...decodedTokens]) {
        for (const value of forbidden) {
          expect(text).not.toContain(value);
        }
      }
    });

    it('LINK-10 counts signed-link requests in the 100 per minute per IP limit and answers the 101st with 429', async () => {
      const a = await signedInUser(app);
      const track = await savedTrack(a.user.id, 'Mine');
      const { url } = (
        await a.api.get(`/tracks/${track.getId()}/stream-url`).expect(200)
      ).body;
      const path = new URL(url).pathname;
      throttlerStorage.reset();

      for (let i = 0; i < 100; i++) {
        await request(app.getHttpServer())
          .get(path)
          .set('Range', 'bytes=0-0')
          .expect(HttpStatus.PARTIAL_CONTENT);
      }
      await request(app.getHttpServer())
        .get(path)
        .set('Range', 'bytes=0-0')
        .expect(HttpStatus.TOO_MANY_REQUESTS);
    });
  });
});

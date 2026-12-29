import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { signedInUser } from '@src/__test__/support/auth.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { AppModule } from '@src/app.module.js';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { CoverEntity } from '@src/core/entity/cover.entity.js';
import { TrackEntity } from '@src/core/entity/track.entity.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';

const SHORT_MP3 = './test/fixtures/short.mp3';
const SAMPLE_JPG = './test/fixtures/sample.jpg';
const MIGRATIONS = path.join(import.meta.dirname, '../../database/migrations');
/** A signed link as `MediaLinkSigner` builds it under the tests' `API_URL`. */
const MEDIA_LINK = /^http:\/\/api\.test\/media\/[\w-]+\.[\w-]{43}$/;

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
      .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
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
    { cover = true } = {},
  ): Promise<TrackEntity> {
    const audioKey = `audio/${randomUUID()}.mp3`;
    await disk.put(audioKey, fs.readFileSync(SHORT_MP3), {
      contentType: 'audio/mpeg',
    });
    let coverKey: string | undefined;
    if (cover) {
      coverKey = `covers/${randomUUID()}.jpg`;
      await disk.put(coverKey, fs.readFileSync(SAMPLE_JPG), {
        contentType: 'image/jpeg',
      });
    }
    const track = TrackEntity.createNew({
      ownerId,
      title,
      artist: 'Nobody',
      audio: AudioEntity.createNew({
        url: audioKey,
        sizeInKb: 17,
        duration: 1,
      }),
      cover: coverKey ? CoverEntity.createNew({ url: coverKey }) : undefined,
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
      const before = folders.filter((name) => !name.endsWith('_user_library'));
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
        await savedTrack(a.user.id, `Track ${i}`, { cover: false });
      }

      const response = await a.api.get('/tracks').expect(HttpStatus.OK);

      expect(response.body.page).toBe(1);
      expect(response.body.limit).toBe(20);
      expect(response.body.total).toBe(21);
      expect(response.body.items).toHaveLength(20);
    });

    it('RESP-01 answers each listed track as { id, title, artist, duration, audio: { id, sizeInKb }, cover: { id, url } | null, createdAt, updatedAt }', async () => {
      const a = await signedInUser(app);
      const withCover = await savedTrack(a.user.id, 'With cover');
      const withoutCover = await savedTrack(a.user.id, 'Without cover', {
        cover: false,
      });

      const response = await a.api.get('/tracks').expect(HttpStatus.OK);

      const byId = Object.fromEntries(
        response.body.items.map((item: { id: string }) => [item.id, item]),
      );
      expect(byId[withCover.getId()]).toEqual({
        id: withCover.getId(),
        title: 'With cover',
        artist: 'Nobody',
        duration: 1,
        audio: { id: withCover.getAudio().getId(), sizeInKb: 17 },
        cover: {
          id: withCover.getCover()!.getId(),
          url: expect.stringMatching(MEDIA_LINK),
        },
        createdAt: withCover.getCreatedAt().toISOString(),
        updatedAt: withCover.getUpdatedAt().toISOString(),
      });
      expect(byId[withoutCover.getId()].cover).toBeNull();
      expect(byId[withoutCover.getId()].audio).toEqual({
        id: withoutCover.getAudio().getId(),
        sizeInKb: 17,
      });
    });

    it('RESP-01 answers the upload in the same shape, with a signed cover link', async () => {
      const a = await signedInUser(app);

      const response = await upload(a.api).expect(HttpStatus.CREATED);

      expect(response.body).toEqual({
        id: expect.any(String),
        title: 'Silence',
        artist: 'Nobody',
        duration: 1,
        audio: { id: expect.any(String), sizeInKb: 17 },
        cover: {
          id: expect.any(String),
          url: expect.stringMatching(MEDIA_LINK),
        },
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });
  });
});

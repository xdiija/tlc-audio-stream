import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '@src/app.module.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { VIDEOS_DISK } from '@src/persistence/storage/storage.config.js';
import fs from 'fs';
import request from 'supertest';

const SAMPLE_MP3 = './test/fixtures/sample.mp3';
const SAMPLE_JPG = './test/fixtures/sample.jpg';
const SAMPLE_MP3_BYTES = fs.statSync(SAMPLE_MP3).size; // 417010

describe('TrackController (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let trackRepository: TrackRepository;
  // Stands in for MinIO, so the tests don't need it running.
  const disk = new InMemoryDisk();

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: VIDEOS_DISK, disks: { [VIDEOS_DISK]: disk } })
      .compile();

    app = module.createNestApplication();
    await app.init();

    trackRepository = module.get(TrackRepository);
  });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2023-01-01'));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await trackRepository.clear();
    disk.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  function uploadSample() {
    return request(app.getHttpServer())
      .post('/tracks')
      .attach('audio', SAMPLE_MP3, { contentType: 'audio/mpeg' })
      .attach('cover', SAMPLE_JPG, { contentType: 'image/jpeg' })
      .field('title', 'Silence')
      .field('artist', 'Nobody');
  }

  describe('/tracks (POST)', () => {
    it('TRK-01 returns 201 with the track, its audio and its cover', async () => {
      const response = await uploadSample().expect(HttpStatus.CREATED);

      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        title: 'Silence',
        artist: 'Nobody',
        duration: 26,
        audio: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          url: expect.any(String),
          sizeInKb: Math.ceil(SAMPLE_MP3_BYTES / 1024),
        },
        cover: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          url: expect.any(String),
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

      expect(response.body.audio.url).toMatch(/^audio\/[0-9a-f-]{36}\.mp3$/);
      expect(response.body.cover.url).toMatch(/^covers\/[0-9a-f-]{36}\.jpg$/);
      expect(disk.keys()).toEqual(
        expect.arrayContaining([
          response.body.audio.url,
          response.body.cover.url,
        ]),
      );
      expect(disk.keys()).toHaveLength(2);

      const saved = await trackRepository.findById(response.body.id);
      expect(saved?.getAudio().getUrl()).toBe(response.body.audio.url);
      expect(saved?.getCover()?.getUrl()).toBe(response.body.cover.url);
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
  });
});

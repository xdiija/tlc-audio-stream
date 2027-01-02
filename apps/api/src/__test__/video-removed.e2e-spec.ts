import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '@src/app.module.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

describe('Video domain removed (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({
        default: MEDIA_DISK,
        disks: { [MEDIA_DISK]: new InMemoryDisk() },
      })
      .compile();

    app = module.createNestApplication();
    await app.init();
    prismaService = module.get(PrismaService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('MIG-01 answers POST /content/video with 404', async () => {
    await request(app.getHttpServer())
      .post('/content/video')
      .attach('video', './test/fixtures/sample.mp4')
      .attach('thumbnail', './test/fixtures/sample.jpg')
      .field('title', 'Test Video')
      .field('description', 'This is a test video')
      .expect(HttpStatus.NOT_FOUND);
  });

  it('MIG-02 has the Track and Audio tables and none of the video tables, nor Cover (remove-covers NOCOV-03)', async () => {
    const tables = await prismaService.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'`;
    const names = tables.map((t) => t.table_name);

    expect(names).toEqual(expect.arrayContaining(['Track', 'Audio']));
    for (const gone of [
      'Content',
      'Movie',
      'TvShow',
      'episode',
      'Video',
      'Thumbnail',
      'Cover',
    ]) {
      expect(names).not.toContain(gone);
    }
  });

  it('MIG-02 has no Content_type_enum type', async () => {
    const types = await prismaService.$queryRaw<{ typname: string }[]>`
      SELECT typname FROM pg_type WHERE typname = 'Content_type_enum'`;

    expect(types).toEqual([]);
  });
});

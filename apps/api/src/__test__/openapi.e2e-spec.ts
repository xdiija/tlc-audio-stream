import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test } from '@nestjs/testing';
import { AppModule } from '@src/app.module.js';
import {
  buildOpenApiDocument,
  serializeOpenApiDocument,
} from '@src/http/openapi/openapi.document.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

describe('OpenAPI document (e2e)', () => {
  it('MONO-02 the committed web/src/api/openapi.json matches the controllers (run `yarn openapi` after an API change)', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({
        default: MEDIA_DISK,
        disks: { [MEDIA_DISK]: new InMemoryDisk() },
      })
      .compile();
    const app = module.createNestApplication();
    try {
      const committed = await readFile(
        join(process.cwd(), '..', '..', 'web', 'src', 'api', 'openapi.json'),
        'utf8',
      );
      expect(serializeOpenApiDocument(buildOpenApiDocument(app))).toBe(
        committed,
      );
    } finally {
      await module.close();
    }
  });

  it('COOK-02 no response schema in the document has a refreshToken field', async () => {
    const committed = JSON.parse(
      await readFile(
        join(process.cwd(), '..', '..', 'web', 'src', 'api', 'openapi.json'),
        'utf8',
      ),
    ) as { components: { schemas: Record<string, { properties?: object }> } };

    for (const [name, schema] of Object.entries(committed.components.schemas)) {
      expect(Object.keys(schema.properties ?? {}), name).not.toContain(
        'refreshToken',
      );
    }
  });
});

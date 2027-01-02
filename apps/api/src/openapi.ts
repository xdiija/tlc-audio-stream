import { NestFactory } from '@nestjs/core';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppModule } from './app.module.js';
import {
  buildOpenApiDocument,
  serializeOpenApiDocument,
} from './http/openapi/openapi.document.js';

// Writes the OpenAPI document the front-end generates its types from (`yarn openapi`).
const app = await NestFactory.create(AppModule, { logger: false });
const target = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'web',
  'src',
  'api',
  'openapi.json',
);
await writeFile(target, serializeOpenApiDocument(buildOpenApiDocument(app)));
await app.close();

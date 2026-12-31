import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { server } from './server';

// jsdom's FormData, File and Blob are not the ones Node's fetch can send: a multipart upload would
// fail before reaching the mocked API. Use Node's (its FormData comes from a parsed Response).
const NodeFormData = (
  await new Response(new URLSearchParams('a=1')).formData()
).constructor as typeof FormData;
Object.assign(globalThis, {
  FormData: NodeFormData,
  File: NodeFile,
  Blob: NodeBlob,
});

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

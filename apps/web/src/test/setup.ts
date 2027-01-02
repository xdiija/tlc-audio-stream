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

// jsdom implements no playback: play() and pause() flip `paused` and fire their events; play()
// has the media loaded (`readyState` 4) and load() empties it (0).
const PAUSED = Symbol('paused');
const READY = Symbol('readyState');
type Media = HTMLMediaElement & { [PAUSED]?: boolean; [READY]?: number };
Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
  configurable: true,
  get(this: Media) {
    return this[PAUSED] ?? true;
  },
});
Object.defineProperty(HTMLMediaElement.prototype, 'readyState', {
  configurable: true,
  get(this: Media) {
    return this[READY] ?? 0;
  },
});
HTMLMediaElement.prototype.play = function (this: Media) {
  this[PAUSED] = false;
  this[READY] = 4;
  // No `playing`: that comes only when media really starts (a test fires it when it needs it).
  this.dispatchEvent(new Event('play'));
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = function (this: Media) {
  if (this[PAUSED] === false) {
    this[PAUSED] = true;
    this.dispatchEvent(new Event('pause'));
  }
};
HTMLMediaElement.prototype.load = function (this: Media) {
  this[PAUSED] = true;
  this[READY] = 0;
};

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

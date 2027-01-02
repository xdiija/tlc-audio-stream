import { describe, expect, it } from 'vitest';
import { track } from '@/test/fixtures';
import { nextReady } from './queue';

describe('nextReady', () => {
  const a = track();
  const importing = track({ status: 'importing', duration: null, audio: null });
  const failed = track({
    status: 'failed',
    failureReason: 'unavailable',
    duration: null,
    audio: null,
  });
  const b = track();
  const list = [a, importing, failed, b];

  it('PLAY-03 skips tracks that are not ready, both ways', () => {
    expect(nextReady(list, a.id, 1)).toBe(b);
    expect(nextReady(list, b.id, -1)).toBe(a);
  });

  it('PLAY-03 has nothing after the last or before the first', () => {
    expect(nextReady(list, b.id, 1)).toBeNull();
    expect(nextReady(list, a.id, -1)).toBeNull();
  });

  it('PLAY-03 has nothing when the current track left the list', () => {
    expect(nextReady(list, 'gone', 1)).toBeNull();
  });
});

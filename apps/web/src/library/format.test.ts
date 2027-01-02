import { describe, expect, it } from 'vitest';
import { formatDuration } from './format';

describe('formatDuration', () => {
  it('LIB-02 shows m:ss under one hour', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(26)).toBe('0:26');
    expect(formatDuration(180)).toBe('3:00');
    expect(formatDuration(3599)).toBe('59:59');
  });

  it('LIB-02 shows h:mm:ss from one hour', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});

import { describe, expect, it } from 'vitest';
import { track } from '@/test/fixtures';
import { flattenPages, nextPage, removeTrack } from './cache';
import type { TrackPage } from './types';

const page = (n: number, items: TrackPage['items'], total: number) => ({
  items,
  page: n,
  limit: 20,
  total,
});

describe('the loaded pages', () => {
  it('LIB-03 asks for the next page while fewer tracks are loaded than total', () => {
    const first = page(
      1,
      Array.from({ length: 20 }, () => track()),
      25,
    );
    expect(nextPage(first, [first])).toBe(2);

    const second = page(
      2,
      Array.from({ length: 5 }, () => track()),
      25,
    );
    expect(nextPage(second, [first, second])).toBeUndefined();
  });

  it('LIB-03 shows a track once even when an offset shift repeats it on the next page', () => {
    const shifted = track({ title: 'Repetida' });
    const first = page(1, [track(), shifted], 4);
    const second = page(2, [shifted, track()], 4);

    const { tracks, total } = flattenPages({
      pages: [first, second],
      pageParams: [1, 2],
    });

    expect(tracks.map((t) => t.title)).toEqual([
      first.items[0].title,
      'Repetida',
      second.items[1].title,
    ]);
    expect(total).toBe(4);
  });
});

describe('removeTrack', () => {
  it('LIB-08 drops the track from every page and lowers each total by one', () => {
    const a = track();
    const b = track();
    const data = {
      pages: [
        { items: [a], page: 1, limit: 1, total: 2 },
        { items: [b], page: 2, limit: 1, total: 2 },
      ],
      pageParams: [1, 2],
    };
    const after = removeTrack(data, a.id)!;
    expect(after.pages.map((p) => p.items)).toEqual([[], [b]]);
    expect(after.pages.map((p) => p.total)).toEqual([1, 1]);
  });
});

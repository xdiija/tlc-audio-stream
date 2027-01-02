import { ConfigService } from '@nestjs/config';
import { MediaLinkSigner } from '@src/http/rest/media/media-link.signer.js';
import { createHmac } from 'node:crypto';

const SECRET = 'unit-test-media-link-secret-of-32-chars-or-more';
const TRACK_ID = '6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b';
const OTHER_TRACK_ID = '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d';
const START = new Date('2026-06-01T12:00:00.000Z').getTime();

describe('MediaLinkSigner', () => {
  const signer = new MediaLinkSigner(
    new ConfigService({
      MEDIA_LINK_SECRET: SECRET,
      API_URL: 'https://api.example.com/',
    }),
  );
  const tokenOf = (url: string) => url.split('/media/')[1];
  /** A payload re-signed with the real secret: what only the server can make. */
  const forge = (claims: object) => {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signature = createHmac('sha256', SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${signature}`;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('LINK-01 signs an absolute link under API_URL that expires exactly 1 hour later', () => {
    const link = signer.sign(TRACK_ID, 'stream');

    expect(link.url).toMatch(
      /^https:\/\/api\.example\.com\/media\/[\w-]+\.[\w-]{43}$/,
    );
    expect(link.expiresAt).toEqual(new Date(START + 60 * 60 * 1000));
    expect(signer.verify(tokenOf(link.url))).toEqual({
      trackId: TRACK_ID,
      kind: 'stream',
    });
  });

  it('LINK-07 accepts a link up to its last millisecond and refuses it 1 ms later', () => {
    const token = tokenOf(signer.sign(TRACK_ID, 'download').url);

    vi.setSystemTime(START + 60 * 60 * 1000);
    expect(signer.verify(token)).toEqual({
      trackId: TRACK_ID,
      kind: 'download',
    });
    vi.setSystemTime(START + 60 * 60 * 1000 + 1);
    expect(signer.verify(token)).toBeNull();
  });

  it('LINK-07 refuses a link whose last signature character was changed, whatever it becomes', () => {
    const token = tokenOf(signer.sign(TRACK_ID, 'stream').url);
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    for (const char of alphabet) {
      if (char === token.at(-1)) continue;
      expect(signer.verify(token.slice(0, -1) + char)).toBeNull();
    }
  });

  it.each([
    ['an inserted *', (t: string) => `${t.slice(0, -5)}*${t.slice(-5)}`],
    ['an appended !', (t: string) => `${t}!`],
    [
      'a changed payload character',
      (t: string) => `${t[0] === 'e' ? 'f' : 'e'}${t.slice(1)}`,
    ],
    ['no signature', (t: string) => t.split('.')[0]],
    ['an empty token', () => ''],
  ])('LINK-07 refuses a link with %s', (_name, edit) => {
    const token = tokenOf(signer.sign(TRACK_ID, 'stream').url);

    expect(signer.verify(edit(token))).toBeNull();
  });

  it('LINK-07 refuses a link signed with another secret', () => {
    const other = new MediaLinkSigner(
      new ConfigService({
        MEDIA_LINK_SECRET: 'another-secret-that-is-also-32-characters-long',
        API_URL: 'https://api.example.com',
      }),
    );

    expect(
      signer.verify(tokenOf(other.sign(TRACK_ID, 'stream').url)),
    ).toBeNull();
  });

  it('LINK-07 refuses another track, kind or expiry spliced onto a real signature', () => {
    const [, signature] = tokenOf(signer.sign(TRACK_ID, 'stream').url).split(
      '.',
    );
    const expires = START + 60 * 60 * 1000;
    const splice = (claims: object) =>
      `${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`;

    expect(
      signer.verify(splice({ t: OTHER_TRACK_ID, k: 's', e: expires })),
    ).toBeNull();
    expect(
      signer.verify(splice({ t: TRACK_ID, k: 'd', e: expires })),
    ).toBeNull();
    expect(
      signer.verify(splice({ t: TRACK_ID, k: 's', e: expires * 2 })),
    ).toBeNull();
  });

  it('LINK-07 refuses well-signed payloads that are not a link', () => {
    const expires = START + 1000;

    expect(
      signer.verify(forge({ t: 'not-a-uuid', k: 's', e: expires })),
    ).toBeNull();
    expect(
      signer.verify(forge({ t: TRACK_ID, k: 'x', e: expires })),
    ).toBeNull();
    expect(
      signer.verify(forge({ t: TRACK_ID, k: 's', e: '9999999999999' })),
    ).toBeNull();
    expect(signer.verify(forge({ t: TRACK_ID, k: 's', e: expires }))).toEqual({
      trackId: TRACK_ID,
      kind: 'stream',
    });
  });

  it('NOCOV-05 refuses a validly signed, unexpired cover link (kind c), and still accepts s and d', () => {
    const claims = { t: TRACK_ID, e: START + 60 * 60 * 1000 };

    expect(signer.verify(forge({ ...claims, k: 'c' }))).toBeNull();
    expect(signer.verify(forge({ ...claims, k: 's' }))).toEqual({
      trackId: TRACK_ID,
      kind: 'stream',
    });
    expect(signer.verify(forge({ ...claims, k: 'd' }))).toEqual({
      trackId: TRACK_ID,
      kind: 'download',
    });
  });
});

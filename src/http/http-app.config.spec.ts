import { corsOptions, parseTrustProxy } from '@src/http/http-app.config.js';

describe('parseTrustProxy', () => {
  it.each([undefined, '', '  ', 'false'])('trusts no proxy for %j', (value) => {
    expect(parseTrustProxy(value)).toBe(false);
  });

  it.each([
    ['1', 1],
    ['2', 2],
    ['0', 0],
  ])('reads %j as %d proxies in front of the app', (value, hops) => {
    expect(parseTrustProxy(value)).toBe(hops);
  });

  it('passes addresses and names through to Express', () => {
    expect(parseTrustProxy(' loopback, 10.0.0.0/8 ')).toBe(
      'loopback, 10.0.0.0/8',
    );
  });

  it('refuses true, which would let a client choose its own IP', () => {
    expect(() => parseTrustProxy('true')).toThrow(/TRUST_PROXY=true/);
  });
});

describe('corsOptions', () => {
  it('allows only the front-end origin, with credentials, whatever path FRONTEND_URL has', () => {
    expect(corsOptions('http://localhost:5173/app/')).toMatchObject({
      origin: ['http://localhost:5173'],
      credentials: true,
    });
  });
});

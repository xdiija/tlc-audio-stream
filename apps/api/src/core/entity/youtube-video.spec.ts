import {
  parseYoutubeVideoId,
  youtubeWatchUrl,
} from '@src/core/entity/youtube-video.js';

const ID = 'jNQXAC9IVRw';

describe('parseYoutubeVideoId', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `http://youtu.be/${ID}`,
    `https://WWW.YouTube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `https://www.youtube.com/watch?v=${ID}&t=42s`,
  ])('IMP-05 accepts %s', (url) => {
    expect(parseYoutubeVideoId(url)).toBe(ID);
  });

  it('IMP-05 imports only video v from a watch link with a list parameter', () => {
    expect(
      parseYoutubeVideoId(
        `https://www.youtube.com/watch?v=${ID}&list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI&index=3`,
      ),
    ).toBe(ID);
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a number', 42],
    ['an array', [`https://youtu.be/${ID}`]],
    ['an object', { url: `https://youtu.be/${ID}` }],
    ['empty', ''],
    ['not a URL', 'jNQXAC9IVRw'],
    ['another host', `https://vimeo.com/watch?v=${ID}`],
    ['a look-alike host', `https://youtube.com.evil.test/watch?v=${ID}`],
    ['a subdomain trick', `https://www.youtube.com@evil.test/watch?v=${ID}`],
    ['credentials', `https://user:pass@www.youtube.com/watch?v=${ID}`],
    ['a port', `https://www.youtube.com:8443/watch?v=${ID}`],
    ['an internal address', `http://localhost:9000/watch?v=${ID}`],
    ['another protocol', `ftp://www.youtube.com/watch?v=${ID}`],
    ['javascript', `javascript:alert(1)//youtu.be/${ID}`],
    [
      'a playlist',
      'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
    ],
    [
      'a watch link with only a list',
      'https://www.youtube.com/watch?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
    ],
    ['a channel', 'https://www.youtube.com/@LofiGirl'],
    ['a channel live page', 'https://www.youtube.com/@LofiGirl/live'],
    ['the home page', 'https://www.youtube.com/'],
    ['two v parameters', `https://www.youtube.com/watch?v=${ID}&v=aaaaaaaaaaa`],
    ['an id too short', 'https://youtu.be/jNQXAC9IVR'],
    ['an id too long', 'https://youtu.be/jNQXAC9IVRww'],
    ['an id with other characters', 'https://youtu.be/jNQXAC9IV.w'],
    ['a youtu.be path with more segments', `https://youtu.be/${ID}/extra`],
    ['shorts on another host', `https://music.youtube.com/shorts/${ID}`],
    [
      'a shorts path with more segments',
      `https://www.youtube.com/shorts/${ID}/x`,
    ],
    [
      'a URL over 2048 characters',
      `https://www.youtube.com/watch?v=${ID}&x=${'a'.repeat(2048)}`,
    ],
  ])('IMP-06 refuses %s', (_name, url) => {
    expect(parseYoutubeVideoId(url)).toBeUndefined();
  });

  it('IMP-06 N3 hands YouTube only a watch URL built from the checked id', () => {
    expect(youtubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  });
});

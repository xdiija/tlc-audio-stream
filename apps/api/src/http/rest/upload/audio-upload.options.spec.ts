import {
  AUDIO_CONTENT_TYPE,
  detectMp3,
} from '@src/http/rest/upload/audio-upload.options.js';

describe('detectMp3', () => {
  const bytes = (...values: number[]) =>
    Buffer.concat([Buffer.from(values), Buffer.alloc(14)]);

  it('TRK-14 recognizes a file that starts with an ID3 tag', () => {
    expect(
      detectMp3(Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1')),
    ).toBe(AUDIO_CONTENT_TYPE);
  });

  it.each([
    ['MPEG-1 Layer III', 0xfb],
    ['MPEG-1 Layer III without CRC', 0xfa],
    ['MPEG-2 Layer III', 0xf3],
    ['MPEG-2.5 Layer III', 0xe3],
  ])('TRK-14 recognizes a %s frame sync', (_name, second) => {
    expect(detectMp3(bytes(0xff, second, 0x90, 0x64))).toBe(AUDIO_CONTENT_TYPE);
  });

  it.each([
    ['a JPEG', [0xff, 0xd8, 0xff, 0xe0]],
    ['an MPEG-1 Layer II frame', [0xff, 0xfd, 0x90, 0x64]],
    ['an MPEG-1 Layer I frame', [0xff, 0xff, 0x90, 0x64]],
    ['a frame with the reserved version', [0xff, 0xeb, 0x90, 0x64]],
    ['a frame with the reserved layer', [0xff, 0xf9, 0x90, 0x64]],
    ['an MP4', [0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70]],
  ])('TRK-14 does not recognize %s', (_name, head) => {
    expect(detectMp3(bytes(...head))).toBeUndefined();
  });

  it('TRK-14 does not recognize text', () => {
    expect(detectMp3(Buffer.from('dasdasdadadasda'))).toBeUndefined();
  });

  it('TRK-14 does not recognize an empty or too short prefix', () => {
    expect(detectMp3(Buffer.alloc(0))).toBeUndefined();
    expect(detectMp3(Buffer.from('ID'))).toBeUndefined();
    expect(detectMp3(Buffer.from([0xff]))).toBeUndefined();
  });
});

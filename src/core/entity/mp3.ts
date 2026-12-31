export const AUDIO_CONTENT_TYPE = 'audio/mpeg';

/**
 * The storage's built-in detection does not recognize MP3. An MP3 starts
 * either with an ID3 tag or with an MPEG audio frame header: 11 sync bits set, a version that
 * is not the reserved `01`, and the layer bits `01` (Layer III).
 */
export function detectMp3(bytes: Buffer): string | undefined {
  if (bytes.length >= 3 && bytes.toString('latin1', 0, 3) === 'ID3') {
    return AUDIO_CONTENT_TYPE;
  }
  if (bytes.length < 2) {
    return undefined;
  }
  const [b0, b1] = bytes;
  const frameSync = b0 === 0xff && (b1 & 0xe0) === 0xe0;
  const version = (b1 >> 3) & 0b11;
  const layer = (b1 >> 1) & 0b11;
  return frameSync && version !== 0b01 && layer === 0b01
    ? AUDIO_CONTENT_TYPE
    : undefined;
}

import type { MulterModuleOptions } from '@nestjs/platform-express';
import { uploadToDisk } from '@nestjs/storage';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { randomUUID } from 'crypto';

export const AUDIO_CONTENT_TYPE = 'audio/mpeg';
export const INVALID_FILE_TYPE_MESSAGE =
  'Invalid file type. Only audio/mpeg is supported.';

/**
 * The multipart fields of a track upload. `cover` is still accepted so an older client's
 * upload goes through, but its file is skipped by `fileFilter` and never stored (NOCOV-02).
 */
export const TRACK_UPLOAD_FIELDS = [
  { name: 'audio', maxCount: 1 },
  { name: 'cover', maxCount: 1 },
];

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

/** Multer options for `FileFieldsInterceptor`: each file streams straight into MinIO. */
export const audioUploadOptions: MulterModuleOptions = {
  storage: uploadToDisk({
    disk: MEDIA_DISK,
    // Checked against the file's bytes (not the client's claim) before anything is stored.
    contentTypes: [AUDIO_CONTENT_TYPE],
    detectContentType: detectMp3,
    key: (file) => `audio/${randomUUID()}${file.extension}`,
  }),
  // Only the audio reaches the storage: a cover file is skipped before any byte is stored.
  fileFilter: (_req, file, callback) =>
    callback(null, file.fieldname === 'audio'),
  limits: { fileSize: AudioEntity.MAX_AUDIO_BYTES },
};

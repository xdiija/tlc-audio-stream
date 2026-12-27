import type { MulterModuleOptions } from '@nestjs/platform-express';
import { uploadToDisk } from '@nestjs/storage';
import { VIDEOS_DISK } from '@src/persistence/storage/storage.config.js';
import { randomUUID } from 'crypto';

export const AUDIO_CONTENT_TYPE = 'audio/mpeg';
export const COVER_CONTENT_TYPE = 'image/jpeg';

/** The multipart fields of a track upload. */
export const TRACK_UPLOAD_FIELDS = [
  { name: 'audio', maxCount: 1 },
  { name: 'cover', maxCount: 1 },
];

/**
 * The storage's built-in detection recognizes JPEG by its bytes but not MP3. An MP3 starts with
 * an ID3 tag.
 */
export function detectMp3(bytes: Buffer): string | undefined {
  return bytes.length >= 3 && bytes.toString('latin1', 0, 3) === 'ID3'
    ? AUDIO_CONTENT_TYPE
    : undefined;
}

/** Multer options for `FileFieldsInterceptor`: each file streams straight into MinIO. */
export const audioUploadOptions: MulterModuleOptions = {
  storage: uploadToDisk({
    disk: VIDEOS_DISK,
    // Checked against the file's bytes (not the client's claim) before anything is stored.
    contentTypes: [AUDIO_CONTENT_TYPE, COVER_CONTENT_TYPE],
    detectContentType: detectMp3,
    key: (file) =>
      `${file.fieldname === 'audio' ? 'audio' : 'covers'}/${randomUUID()}${file.extension}`,
  }),
};

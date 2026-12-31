import type { MulterModuleOptions } from '@nestjs/platform-express';
import { uploadToDisk } from '@nestjs/storage';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { AUDIO_CONTENT_TYPE, detectMp3 } from '@src/core/entity/mp3.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { randomUUID } from 'crypto';

// Moved to the core (the YouTube import checks bytes too); re-exported for the upload's callers.
export { AUDIO_CONTENT_TYPE, detectMp3 };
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

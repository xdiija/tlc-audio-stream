import { Injectable } from '@nestjs/common';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import { parseStream } from 'music-metadata';

/** Reads what the stored audio file itself says about it. */
@Injectable()
export class AudioMetadataService {
  constructor(private readonly mediaStorageService: MediaStorageService) {}

  /**
   * The duration of the stored MP3 in seconds, or `undefined` when the file has none that can be
   * read. Errors opening the file (storage down, key missing) are not caught.
   */
  async readDurationInSeconds(key: string): Promise<number | undefined> {
    const body = await this.mediaStorageService.open(key);
    try {
      const metadata = await parseStream(
        body,
        { mimeType: 'audio/mpeg' },
        { duration: true },
      );
      return metadata.format.duration;
    } catch {
      return undefined;
    } finally {
      body.destroy();
    }
  }
}

import { Injectable, StreamableFile } from '@nestjs/common';
import { InjectDisk, serveFile, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';
import type { Readable } from 'stream';
import { MEDIA_DISK } from './storage.config.js';

/** Access to the files (audio and covers) kept in MinIO. */
@Injectable()
export class MediaStorageService {
  constructor(
    @InjectDisk(MEDIA_DISK) private readonly mediaDisk: StorageDisk,
  ) {}

  /** Removes files from the bucket. Keys that don't exist are ignored. */
  async delete(keys: string[]): Promise<void> {
    if (keys.length > 0) {
      await this.mediaDisk.delete(keys);
    }
  }

  /** The file's body, to read on the server. Read it to the end or destroy it. */
  async open(key: string): Promise<Readable> {
    const download = await this.mediaDisk.get(key);
    return download.body;
  }

  /**
   * Streams a file as the HTTP response. A `Range` request gets 206 Partial Content (what
   * lets an <audio> element seek); a missing file is a 404. `inline` by default; a download
   * passes `attachment` and its file name.
   */
  async stream(
    key: string,
    req: Request,
    res: Response,
    {
      disposition = 'inline',
      filename,
    }: { disposition?: 'inline' | 'attachment'; filename?: string } = {},
  ): Promise<StreamableFile | undefined> {
    return serveFile(this.mediaDisk, key, {
      req,
      res,
      disposition,
      ...(filename !== undefined && { filename }),
    });
  }
}

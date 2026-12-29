import { Logger, UnauthorizedException } from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { OwnerNotFoundException } from '@src/core/exception/owner-not-found.exception.js';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import { MediaLinkSigner } from '@src/http/rest/media/media-link.signer.js';
import { TrackController } from './track.controller.js';

function storedUpload(
  key: string,
  contentType: string,
  size = 100,
): StoredUpload {
  return {
    fieldname: '',
    originalname: '',
    encoding: '7bit',
    mimetype: contentType,
    size,
    key,
    contentType,
  };
}

describe('TrackController', () => {
  let controller: TrackController;
  const trackManagementService = { createTrack: vi.fn() };
  const mediaStorageService = { delete: vi.fn() };
  const audio = storedUpload('audio/a.mp3', 'audio/mpeg', 417010);
  const cover = storedUpload('covers/a.jpg', 'image/jpeg');
  const body = { title: 'Silence', artist: 'Nobody' };
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'a@example.com',
    name: 'A',
    emailVerified: true,
    createdAt: new Date(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TrackController],
      providers: [
        { provide: TrackManagementService, useValue: trackManagementService },
        { provide: MediaStorageService, useValue: mediaStorageService },
        { provide: MediaLinkSigner, useValue: { sign: vi.fn() } },
      ],
    }).compile();
    controller = module.get(TrackController);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TRK-12 keeps the original error and logs the keys when deleting the files also fails', async () => {
    trackManagementService.createTrack.mockRejectedValue(
      new Error('database down'),
    );
    mediaStorageService.delete.mockRejectedValue(new Error('minio down'));
    const logged = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(
      controller.uploadTrack(user, body, { audio: [audio], cover: [cover] }),
    ).rejects.toThrow('database down');

    expect(mediaStorageService.delete).toHaveBeenCalledWith([
      'audio/a.mp3',
      'covers/a.jpg',
    ]);
    expect(logged).toHaveBeenCalledWith(
      'Could not delete uploaded files: audio/a.mp3, covers/a.jpg',
      expect.stringContaining('minio down'),
    );
  });

  it('OWN-03 answers 401 and deletes the uploaded files when the owner is gone at save time', async () => {
    trackManagementService.createTrack.mockRejectedValue(
      new OwnerNotFoundException(),
    );
    mediaStorageService.delete.mockResolvedValue(undefined);

    await expect(
      controller.uploadTrack(user, body, { audio: [audio], cover: [cover] }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(mediaStorageService.delete).toHaveBeenCalledWith([
      'audio/a.mp3',
      'covers/a.jpg',
    ]);
  });
});

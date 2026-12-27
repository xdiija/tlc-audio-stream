import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AudioNotFoundException } from '@src/core/exception/audio-not-found.exception.js';
import { MediaPlayerService } from '@src/core/service/media-player.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import type { Request, Response } from 'express';
import { MediaPlayerController } from './media-player.controller.js';

describe('MediaPlayerController', () => {
  let controller: MediaPlayerController;
  const mediaPlayerService = { prepareStreaming: vi.fn() };
  const mediaStorageService = { delete: vi.fn(), stream: vi.fn() };
  const req = {} as Request;
  const res = {} as Response;

  beforeEach(async () => {
    vi.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MediaPlayerController],
      providers: [
        { provide: MediaPlayerService, useValue: mediaPlayerService },
        { provide: MediaStorageService, useValue: mediaStorageService },
      ],
    }).compile();

    controller = module.get(MediaPlayerController);
  });

  it('PLAY-01 streams the audio stored under its url', async () => {
    mediaPlayerService.prepareStreaming.mockResolvedValue('audio/a.mp3');

    await controller.streamAudio('1', req, res);

    expect(mediaStorageService.stream).toHaveBeenCalledWith(
      'audio/a.mp3',
      req,
      res,
    );
  });

  it('PLAY-03 throws 404 when the audio does not exist', async () => {
    mediaPlayerService.prepareStreaming.mockRejectedValue(
      new AudioNotFoundException('audio with id 1 not found'),
    );

    const result = controller.streamAudio('1', req, res);

    await expect(result).rejects.toThrow(NotFoundException);
    await expect(result).rejects.toThrow('audio with id 1 not found');
    expect(mediaStorageService.stream).not.toHaveBeenCalled();
  });

  it('rethrows errors that are not domain exceptions', async () => {
    mediaPlayerService.prepareStreaming.mockRejectedValue(
      new Error('database down'),
    );

    await expect(controller.streamAudio('1', req, res)).rejects.toThrow(
      'database down',
    );
  });
});

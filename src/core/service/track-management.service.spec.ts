import { TrackManagementService } from '@src/core/service/track-management.service.js';
import type { YoutubeImportService } from '@src/core/service/youtube-import.service.js';
import type { TrackRepository } from '@src/persistence/repository/track.repository.js';
import type { AudioMetadataService } from '@src/persistence/storage/audio-metadata.service.js';
import type { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

describe('TrackManagementService', () => {
  const trackRepository = { create: vi.fn() };
  const audioMetadataService = { readDurationInSeconds: vi.fn() };
  const service = new TrackManagementService(
    trackRepository as unknown as TrackRepository,
    audioMetadataService as unknown as AudioMetadataService,
    { delete: vi.fn() } as unknown as MediaStorageService,
    { cancel: vi.fn() } as unknown as YoutubeImportService,
  );
  const data = {
    ownerId: '00000000-0000-4000-8000-000000000001',
    title: 'Silence',
    artist: 'Nobody',
    audioKey: 'audio/a.mp3',
    audioBytes: 417010,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    trackRepository.create.mockImplementation(async (track) => track);
  });

  it.each([
    [26.12, 26],
    [26.6, 27],
    [26.5, 27],
  ])(
    'TRK-04 rounds a duration of %s s to %s with Math.round',
    async (read, expected) => {
      audioMetadataService.readDurationInSeconds.mockResolvedValue(read);

      const track = await service.createTrack(data);

      expect(track.getAudio().getDuration()).toBe(expected);
      expect(
        trackRepository.create.mock.calls[0][0].getAudio().getDuration(),
      ).toBe(expected);
    },
  );

  it.each([
    [417010, 408],
    [1024, 1],
    [1025, 2],
  ])('TRK-15 stores %s bytes as %s KB', async (bytes, kb) => {
    audioMetadataService.readDurationInSeconds.mockResolvedValue(10);

    const track = await service.createTrack({ ...data, audioBytes: bytes });

    expect(track.getAudio().getSizeInKb()).toBe(kb);
  });
});

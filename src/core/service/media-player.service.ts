import { Injectable } from '@nestjs/common';
import { AudioNotFoundException } from '@src/core/exception/audio-not-found.exception.js';
import { AudioRepository } from '@src/persistence/repository/audio.repository.js';

@Injectable()
export class MediaPlayerService {
  constructor(private readonly audioRepository: AudioRepository) {}

  /** The storage key of the audio to stream. */
  async prepareStreaming(audioId: string): Promise<string> {
    const audio = await this.audioRepository.findById(audioId);
    if (!audio) {
      throw new AudioNotFoundException(`audio with id ${audioId} not found`);
    }
    return audio.getUrl();
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

@Injectable()
export class AudioRepository {
  private readonly model: PrismaService['audio'];

  constructor(prismaService: PrismaService) {
    this.model = prismaService.audio;
  }

  async findById(id: string): Promise<AudioEntity | null> {
    try {
      const audio = await this.model.findUnique({ where: { id } });
      if (!audio) {
        return null;
      }
      return AudioEntity.createFrom({
        id: audio.id,
        url: audio.url,
        sizeInKb: audio.sizeInKb,
        duration: audio.duration,
        createdAt: new Date(audio.createdAt),
        updatedAt: new Date(audio.updatedAt),
      });
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message;
    }
    return 'An unexpected error occurred.';
  }

  protected handleAndThrowError(error: unknown): never {
    const errorMessage = this.extractErrorMessage(error);
    if (error instanceof Prisma.PrismaClientValidationError) {
      throw new Error(error.message);
    }

    throw new Error(errorMessage);
  }
}

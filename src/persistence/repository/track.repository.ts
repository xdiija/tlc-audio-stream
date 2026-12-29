import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { CoverEntity } from '@src/core/entity/cover.entity.js';
import { TrackEntity } from '@src/core/entity/track.entity.js';
import { OwnerNotFoundException } from '@src/core/exception/owner-not-found.exception.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

const trackInclude = Prisma.validator<Prisma.TrackInclude>()({
  Audio: true,
  Cover: true,
});

type TrackWithMedia = Prisma.TrackGetPayload<{
  include: typeof trackInclude;
}>;

@Injectable()
export class TrackRepository {
  private readonly model: PrismaService['track'];

  constructor(prismaService: PrismaService) {
    this.model = prismaService.track;
  }

  /** Writes the track with its audio and cover in one statement. */
  async create(track: TrackEntity): Promise<TrackEntity> {
    try {
      const audio = track.getAudio();
      const cover = track.getCover();
      await this.model.create({
        data: {
          id: track.getId(),
          userId: track.getOwnerId(),
          title: track.getTitle(),
          artist: track.getArtist(),
          createdAt: track.getCreatedAt(),
          updatedAt: track.getUpdatedAt(),
          Audio: { create: audio.serialize() },
          ...(cover && { Cover: { create: cover.serialize() } }),
        },
      });
      return track;
    } catch (error) {
      // The owner's row is gone (the account was deleted meanwhile): OWN-03.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new OwnerNotFoundException();
      }
      this.handleAndThrowError(error);
    }
  }

  /** The track, only when it belongs to `ownerId`: another user's is not loaded at all (N1). */
  async findForOwner(
    id: string,
    ownerId: string,
  ): Promise<TrackEntity | undefined> {
    try {
      const track = await this.model.findFirst({
        where: { id, userId: ownerId },
        include: trackInclude,
      });
      if (!track?.Audio) {
        return;
      }
      return this.mapToEntity(track, track.Audio);
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  async findById(id: string): Promise<TrackEntity | undefined> {
    try {
      const track = await this.model.findUnique({
        where: { id },
        include: trackInclude,
      });
      if (!track?.Audio) {
        return;
      }
      return this.mapToEntity(track, track.Audio);
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /**
   * One page of the owner's tracks, newest first (ties by id), and how many they have. A page
   * past the end costs one count and no `OFFSET` (LIB-04).
   */
  async listForOwner(
    ownerId: string,
    page: number,
    limit: number,
  ): Promise<{ items: TrackEntity[]; total: number }> {
    try {
      const total = await this.model.count({ where: { userId: ownerId } });
      if ((page - 1) * limit >= total) {
        return { items: [], total };
      }
      const rows = await this.model.findMany({
        where: { userId: ownerId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: trackInclude,
      });
      return {
        items: rows.flatMap((row) =>
          row.Audio ? [this.mapToEntity(row, row.Audio)] : [],
        ),
        total,
      };
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /**
   * Deletes the owner's track in one statement and returns its storage keys; `undefined` when
   * there is no such track of that owner. Of two concurrent calls, exactly one gets the keys
   * (DEL-03).
   */
  async deleteForOwner(
    id: string,
    ownerId: string,
  ): Promise<string[] | undefined> {
    try {
      const deleted = await this.model.delete({
        where: { id, userId: ownerId },
        include: trackInclude,
      });
      return [deleted.Audio?.url, deleted.Cover?.url].filter(
        (key): key is string => key !== undefined,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return undefined;
      }
      this.handleAndThrowError(error);
    }
  }

  /** Deletes every track. Audio and cover rows go with it (cascade). */
  async clear(): Promise<{ count: number }> {
    try {
      return await this.model.deleteMany();
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  private mapToEntity(
    track: TrackWithMedia,
    audio: NonNullable<TrackWithMedia['Audio']>,
  ): TrackEntity {
    return TrackEntity.createFrom({
      id: track.id,
      ownerId: track.userId,
      title: track.title,
      artist: track.artist,
      createdAt: new Date(track.createdAt),
      updatedAt: new Date(track.updatedAt),
      audio: AudioEntity.createFrom({
        id: audio.id,
        url: audio.url,
        sizeInKb: audio.sizeInKb,
        duration: audio.duration,
        createdAt: new Date(audio.createdAt),
        updatedAt: new Date(audio.updatedAt),
      }),
      cover: track.Cover
        ? CoverEntity.createFrom({
            id: track.Cover.id,
            url: track.Cover.url,
            createdAt: new Date(track.Cover.createdAt),
            updatedAt: new Date(track.Cover.updatedAt),
          })
        : undefined,
    });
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

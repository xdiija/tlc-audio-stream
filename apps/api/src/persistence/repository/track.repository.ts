import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  TrackEntity,
  type TrackFailureReason,
} from '@src/core/entity/track.entity.js';
import { OwnerNotFoundException } from '@src/core/exception/owner-not-found.exception.js';
import { TooManyImportsException } from '@src/core/exception/too-many-imports.exception.js';
import { TrackAlreadyImportedException } from '@src/core/exception/track-already-imported.exception.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

const trackInclude = Prisma.validator<Prisma.TrackInclude>()({
  Audio: true,
});

type TrackWithMedia = Prisma.TrackGetPayload<{
  include: typeof trackInclude;
}>;

@Injectable()
export class TrackRepository {
  private readonly model: PrismaService['track'];

  constructor(private readonly prisma: PrismaService) {
    this.model = prisma.track;
  }

  /** Writes the track with its audio in one statement. */
  async create(track: TrackEntity): Promise<TrackEntity> {
    try {
      const audio = track.getAudio();
      await this.model.create({
        data: {
          id: track.getId(),
          userId: track.getOwnerId(),
          title: track.getTitle(),
          artist: track.getArtist(),
          status: 'ready',
          createdAt: track.getCreatedAt(),
          updatedAt: track.getUpdatedAt(),
          Audio: { create: audio.serialize() },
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

  /**
   * Saves a new import, `importing` (IMP-01). Runs under the owner's row lock, so a user's imports
   * are checked one at a time and a double click cannot pass twice: the same video importing or
   * ready is `TrackAlreadyImportedException` (IMP-08), checked before the limit,
   * `TooManyImportsException` (IMP-11). An owner who is gone is `OwnerNotFoundException`.
   */
  async createImport(track: TrackEntity): Promise<TrackEntity> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const owner = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User" WHERE id = ${track.getOwnerId()}::uuid FOR UPDATE`;
        if (owner.length === 0) {
          throw new OwnerNotFoundException();
        }
        // Scoped to this owner: another user's track neither blocks nor shows (IMP-10, N1).
        const active = await tx.track.findFirst({
          where: {
            userId: track.getOwnerId(),
            sourceVideoId: track.getSourceVideoId(),
            status: { in: ['importing', 'ready'] },
          },
          select: { id: true },
        });
        if (active) {
          throw new TrackAlreadyImportedException();
        }
        const inProgress = await tx.track.count({
          where: { userId: track.getOwnerId(), status: 'importing' },
        });
        if (inProgress >= TooManyImportsException.MAX_IMPORTS_IN_PROGRESS) {
          throw new TooManyImportsException();
        }
        await tx.track.create({
          data: {
            id: track.getId(),
            userId: track.getOwnerId(),
            title: track.getTitle(),
            artist: track.getArtist(),
            status: 'importing',
            sourceVideoId: track.getSourceVideoId(),
            createdAt: track.getCreatedAt(),
            updatedAt: track.getUpdatedAt(),
          },
        });
      });
      return track;
    } catch (error) {
      if (
        error instanceof OwnerNotFoundException ||
        error instanceof TrackAlreadyImportedException ||
        error instanceof TooManyImportsException
      ) {
        throw error;
      }
      this.handleAndThrowError(error);
    }
  }

  /** Sets the title and artist the video's metadata gave, while the track is still importing. */
  async applyMetadata(
    id: string,
    fields: { title?: string; artist?: string },
  ): Promise<void> {
    if (fields.title === undefined && fields.artist === undefined) {
      return;
    }
    try {
      await this.model.updateMany({
        where: { id, status: 'importing' },
        data: { ...fields, updatedAt: new Date() },
      });
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /** Records the key an import writes to; `false` when the track is no longer importing. */
  async setPendingKey(id: string, key: string): Promise<boolean> {
    try {
      const { count } = await this.model.updateMany({
        where: { id, status: 'importing' },
        data: { pendingAudioKey: key },
      });
      return count === 1;
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /**
   * Makes an import `ready` with its audio, in one transaction, only if its owner and the track
   * still exist and it is still `importing`; `false` otherwise (N2). The owner's row is read
   * `FOR SHARE`, so this waits for, or blocks, `UserRepository.delete`'s `FOR UPDATE`.
   */
  async completeImport(
    id: string,
    ownerId: string,
    audio: AudioEntity,
  ): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const owner = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User" WHERE id = ${ownerId}::uuid FOR SHARE`;
        if (owner.length === 0) {
          return false;
        }
        const rows = await tx.$queryRaw<{ status: string }[]>`
          SELECT status::text AS status FROM "Track"
          WHERE id = ${id}::uuid AND "userId" = ${ownerId}::uuid FOR UPDATE`;
        if (rows[0]?.status !== 'importing') {
          return false;
        }
        await tx.track.update({
          where: { id },
          data: {
            status: 'ready',
            failureReason: null,
            pendingAudioKey: null,
            updatedAt: new Date(),
            Audio: { create: audio.serialize() },
          },
        });
        return true;
      });
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /** Ends an import as `failed`, if it is still `importing`. */
  async failImport(id: string, reason: TrackFailureReason): Promise<void> {
    try {
      await this.model.updateMany({
        where: { id, status: 'importing' },
        data: {
          status: 'failed',
          failureReason: reason,
          pendingAudioKey: null,
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /**
   * At start-up, fails every import still `importing` (no job of this process runs it: ADR 0002)
   * as `interrupted`, and returns the keys they were writing to (STAT-06).
   */
  async failAllImporting(): Promise<string[]> {
    try {
      const rows = await this.prisma.$queryRaw<
        { pendingAudioKey: string | null }[]
      >`
        WITH interrupted AS (
          SELECT id, "pendingAudioKey" FROM "Track"
          WHERE status = 'importing'
          FOR UPDATE
        )
        UPDATE "Track" AS t
        SET status = 'failed', "failureReason" = 'interrupted', "pendingAudioKey" = NULL,
            "updatedAt" = now() AT TIME ZONE 'UTC'
        FROM interrupted WHERE t.id = interrupted.id
        RETURNING interrupted."pendingAudioKey"`;
      return rows.flatMap((row) =>
        row.pendingAudioKey ? [row.pendingAudioKey] : [],
      );
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /**
   * Fails every import still `importing` more than `minutes` after it was created, and returns
   * the keys they were writing to. One statement; the `FOR UPDATE` makes it wait for a
   * `completeImport` in flight, which then wins.
   */
  async failStaleImports(minutes: number): Promise<string[]> {
    try {
      const rows = await this.prisma.$queryRaw<
        { pendingAudioKey: string | null }[]
      >`
        WITH stale AS (
          SELECT id, "pendingAudioKey" FROM "Track"
          WHERE status = 'importing'
            AND "createdAt" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${minutes}::int)
          FOR UPDATE
        )
        UPDATE "Track" AS t
        SET status = 'failed', "failureReason" = 'source_error', "pendingAudioKey" = NULL,
            "updatedAt" = now() AT TIME ZONE 'UTC'
        FROM stale WHERE t.id = stale.id
        RETURNING stale."pendingAudioKey"`;
      return rows.flatMap((row) =>
        row.pendingAudioKey ? [row.pendingAudioKey] : [],
      );
    } catch (error) {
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
      return track ? this.mapToEntity(track) : undefined;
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
      return track ? this.mapToEntity(track) : undefined;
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
        items: rows.map((row) => this.mapToEntity(row)),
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
      return await this.prisma.$transaction(async (tx) => {
        // Locked before its audio is read: an import completing meanwhile (`completeImport`)
        // either commits first and its key is read here, or finds the track gone (N2).
        const rows = await tx.$queryRaw<{ pendingAudioKey: string | null }[]>`
          SELECT "pendingAudioKey" FROM "Track"
          WHERE id = ${id}::uuid AND "userId" = ${ownerId}::uuid FOR UPDATE`;
        if (rows.length === 0) {
          return undefined;
        }
        const audio = await tx.audio.findUnique({
          where: { trackId: id },
          select: { url: true },
        });
        await tx.track.delete({ where: { id } });
        return [
          ...(audio ? [audio.url] : []),
          ...(rows[0].pendingAudioKey ? [rows[0].pendingAudioKey] : []),
        ];
      });
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  /** Deletes every track. Audio rows go with it (cascade). */
  async clear(): Promise<{ count: number }> {
    try {
      return await this.model.deleteMany();
    } catch (error) {
      this.handleAndThrowError(error);
    }
  }

  private mapToEntity(track: TrackWithMedia): TrackEntity {
    const audio = track.Audio;
    return TrackEntity.createFrom({
      id: track.id,
      ownerId: track.userId,
      title: track.title,
      artist: track.artist,
      status: track.status,
      failureReason: track.failureReason as TrackFailureReason | null,
      sourceVideoId: track.sourceVideoId,
      createdAt: new Date(track.createdAt),
      updatedAt: new Date(track.updatedAt),
      audio: audio
        ? AudioEntity.createFrom({
            id: audio.id,
            url: audio.url,
            sizeInKb: audio.sizeInKb,
            duration: audio.duration,
            createdAt: new Date(audio.createdAt),
            updatedAt: new Date(audio.updatedAt),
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

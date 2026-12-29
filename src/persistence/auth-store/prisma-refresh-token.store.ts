import { Injectable } from '@nestjs/common';
import type {
  RefreshTokenRecord,
  RefreshTokenStore,
} from '@nestjs/authentication';
import { Prisma, type RefreshToken } from '@prisma/client';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

/** `@nestjs/authentication`'s `refreshTokens` store, on Postgres. */
@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(private readonly prisma: PrismaService) {}

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    return row ? this.toRecord(row) : undefined;
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.refreshToken.create({
      data: {
        id: record.id,
        familyId: record.familyId,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        familyExpiresAt: record.familyExpiresAt,
        usedAt: record.usedAt ?? null,
        claims: (record.claims ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });
    // Keeps the store bounded: families past their absolute lifetime matter no more.
    await this.prisma.refreshToken.deleteMany({
      where: { familyExpiresAt: { lte: record.createdAt } },
    });
    await this.prisma.revokedRefreshFamily.deleteMany({
      where: { familyExpiresAt: { lte: record.createdAt } },
    });
  }

  /** One conditional write: of several concurrent calls, exactly one gets `true`. */
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    const token = await this.prisma.refreshToken.findFirst({
      where: { familyId },
      select: { familyExpiresAt: true },
    });
    // INSERT ... ON CONFLICT DO NOTHING: concurrent revocations of one family never collide.
    await this.prisma.revokedRefreshFamily.createMany({
      data: [{ familyId, familyExpiresAt: token?.familyExpiresAt ?? null }],
      skipDuplicates: true,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const row = await this.prisma.revokedRefreshFamily.findUnique({
      where: { familyId },
    });
    return row !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.findMany({
      where: { userId },
      distinct: ['familyId'],
      select: { familyId: true, familyExpiresAt: true },
    });
    await this.prisma.revokedRefreshFamily.createMany({
      data: families,
      skipDuplicates: true,
    });
  }

  private toRecord(row: RefreshToken): RefreshTokenRecord {
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt && { usedAt: row.usedAt }),
      ...(row.claims !== null && {
        claims: row.claims as Record<string, unknown>,
      }),
    };
  }
}

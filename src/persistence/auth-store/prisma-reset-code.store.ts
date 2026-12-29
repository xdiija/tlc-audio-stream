import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  MagicLinkCodeRecord,
  MagicLinkCodeStore,
} from '@nestjs/authentication';
import type { ResetCode } from '@prisma/client';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

/** How many codes the store keeps at most; the ones that expire first go past it. */
export const RESET_CODE_MAX_PENDING = Symbol('RESET_CODE_MAX_PENDING');

/** `@nestjs/authentication`'s `magicLinkCodes` store, on Postgres: the codes of reset emails. */
@Injectable()
export class PrismaResetCodeStore implements MagicLinkCodeStore {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(RESET_CODE_MAX_PENDING)
    private readonly maxPending: number = 10_000,
  ) {}

  /**
   * Insert first, count second, so parallel calls cannot all slip under `maxPerEmail`.
   * Expired codes go, then the store-wide cap applies.
   */
  async saveMagicLinkCode(
    record: MagicLinkCodeRecord,
    maxPerEmail: number,
  ): Promise<boolean> {
    await this.prisma.resetCode.create({
      data: {
        id: record.id,
        key: record.key,
        hash: record.hash,
        linkId: record.linkId,
        purpose: record.purpose ?? null,
        email: record.email,
        attempts: record.attempts,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      },
    });
    await this.prisma.resetCode.deleteMany({
      where: { expiresAt: { lte: record.createdAt } },
    });
    await this.prisma.$executeRaw`
      DELETE FROM "ResetCode" WHERE id IN (
        SELECT id FROM "ResetCode" ORDER BY "expiresAt" DESC, id OFFSET ${this.maxPending}
      )`;
    const pending = await this.prisma.resetCode.count({
      where: { email: record.email, purpose: record.purpose ?? null },
    });
    if (pending > maxPerEmail) {
      await this.prisma.resetCode.deleteMany({ where: { id: record.id } });
      return false;
    }
    return true;
  }

  /** One atomic increment per code, before the service checks it. */
  async attemptMagicLinkCodes(key: string): Promise<MagicLinkCodeRecord[]> {
    const rows = await this.prisma.$queryRaw<ResetCode[]>`
      UPDATE "ResetCode" SET attempts = attempts + 1 WHERE key = ${key} RETURNING *`;
    return rows.map((row) => this.toRecord(row));
  }

  async deleteMagicLinkCode(id: string): Promise<void> {
    await this.prisma.resetCode.deleteMany({ where: { id } });
  }

  private toRecord(row: ResetCode): MagicLinkCodeRecord {
    return {
      id: row.id,
      key: row.key,
      hash: row.hash,
      linkId: row.linkId,
      ...(row.purpose !== null && {
        purpose: row.purpose as 'password-reset',
      }),
      email: row.email,
      attempts: row.attempts,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }
}

import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  EmailTokenPurpose,
  EmailTokenRecord,
  EmailTokenStore,
} from '@nestjs/authentication';
import { Prisma, type EmailToken } from '@prisma/client';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

/** How many email tokens the store keeps at most; the ones that expire first go past it. */
export const EMAIL_TOKEN_MAX_PENDING = Symbol('EMAIL_TOKEN_MAX_PENDING');

/** `@nestjs/authentication`'s `emailTokens` store, on Postgres. */
@Injectable()
export class PrismaEmailTokenStore implements EmailTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(EMAIL_TOKEN_MAX_PENDING)
    private readonly maxPending: number = 10_000,
  ) {}

  /** A plain insert, then keeps the store bounded: expired tokens go, then the cap applies. */
  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.prisma.emailToken.create({
      data: {
        id: record.id,
        purpose: record.purpose,
        userId: record.userId,
        email: record.email,
        fingerprint: record.fingerprint ?? null,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      },
    });
    await this.prisma.emailToken.deleteMany({
      where: { expiresAt: { lte: record.createdAt } },
    });
    await this.prisma.$executeRaw`
      DELETE FROM "EmailToken" WHERE id IN (
        SELECT id FROM "EmailToken" ORDER BY "expiresAt" DESC, id OFFSET ${this.maxPending}
      )`;
  }

  /** One atomic delete: of concurrent calls, exactly one gets the record. */
  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    try {
      const row = await this.prisma.emailToken.delete({
        where: { id, purpose },
      });
      return this.toRecord(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return undefined;
      }
      throw error;
    }
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.prisma.emailToken.deleteMany({ where: { userId, purpose } });
  }

  private toRecord(row: EmailToken): EmailTokenRecord {
    return {
      id: row.id,
      purpose: row.purpose as EmailTokenPurpose,
      userId: row.userId,
      email: row.email,
      ...(row.fingerprint !== null && { fingerprint: row.fingerprint }),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }
}

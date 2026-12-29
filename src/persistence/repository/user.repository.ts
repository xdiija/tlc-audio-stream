import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import { type AuthUser, UserEntity } from '@src/core/entity/user.entity.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

@Injectable()
export class UserRepository {
  private readonly model: PrismaService['user'];

  constructor(private readonly prisma: PrismaService) {
    this.model = prisma.user;
  }

  async create(user: UserEntity): Promise<UserEntity> {
    await this.model.create({
      data: {
        id: user.getId(),
        email: user.getEmail(),
        name: user.getName(),
        passwordHash: user.getPasswordHash(),
        emailVerifiedAt: user.getEmailVerifiedAt(),
        createdAt: user.getCreatedAt(),
        updatedAt: user.getUpdatedAt(),
      },
    });
    return user;
  }

  /** The signed-in user for a token's `sub`, or `null` when the account is gone. */
  async findById(id: string): Promise<AuthUser | null> {
    const row = await this.model.findUnique({ where: { id } });
    return row ? this.mapToEntity(row).serialize() : null;
  }

  /** `email` must already be normalized (`UserEntity.normalizeEmail`). */
  async findByEmail(email: string): Promise<UserEntity | null> {
    const row = await this.model.findUnique({ where: { email } });
    return row ? this.mapToEntity(row) : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.model.update({
      where: { id },
      data: { passwordHash, updatedAt: new Date() },
    });
  }

  /** Marks the address verified only while it is still the user's: one conditional update. */
  async markVerified(id: string, email: string): Promise<boolean> {
    const { count } = await this.model.updateMany({
      where: { id, email },
      data: { emailVerifiedAt: new Date(), updatedAt: new Date() },
    });
    return count === 1;
  }

  /**
   * Deletes the user with its refresh tokens, email tokens and reset codes, in one transaction.
   * The token tables have no foreign key to `User` (see schema.prisma).
   */
  async delete(id: string): Promise<void> {
    const user = await this.model.findUnique({ where: { id } });
    if (!user) {
      return;
    }
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { userId: id } }),
      this.prisma.emailToken.deleteMany({ where: { userId: id } }),
      this.prisma.resetCode.deleteMany({ where: { email: user.email } }),
      this.model.delete({ where: { id } }),
    ]);
  }

  /** Deletes every user and every stored token (tests). */
  async clear(): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany(),
      this.prisma.revokedRefreshFamily.deleteMany(),
      this.prisma.emailToken.deleteMany(),
      this.prisma.resetCode.deleteMany(),
      this.model.deleteMany(),
    ]);
  }

  private mapToEntity(row: User): UserEntity {
    return UserEntity.createFrom({
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.passwordHash,
      emailVerifiedAt: row.emailVerifiedAt,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    });
  }
}

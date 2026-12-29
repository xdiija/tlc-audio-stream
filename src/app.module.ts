import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailModule } from '@nestjs/mail';
import { ThrottlerModule } from '@nestjs/throttler';
import { createObserveModule } from '@nestjs/observe';
import { StorageModule } from '@nestjs/storage';
import { createAuthenticationOptions } from './auth/auth.config.js';
import { AuthStorageRegistrar } from './auth/auth-storage.registrar.js';
import { AppEmailVerificationHandler } from './auth/email-verification.handler.js';
import { AppPasswordResetHandler } from './auth/password-reset.handler.js';
import { IpThrottlerGuard } from './auth/ip-throttler.guard.js';
import { JwtAuth } from './auth/jwt-auth.provider.js';
import { throttlerOptions } from './auth/throttler.config.js';
import { AccountService } from './core/service/account.service.js';
import { MediaPlayerService } from './core/service/media-player.service.js';
import { TrackManagementService } from './core/service/track-management.service.js';
import { OBSERVE_REDACTED_KEYS, OBSERVE_SERVICE_ID } from './observe.config.js';
import { AuthController } from './http/rest/controller/auth.controller.js';
import { MediaController } from './http/rest/controller/media.controller.js';
import { MeController } from './http/rest/controller/me.controller.js';
import { MediaPlayerController } from './http/rest/controller/media-player.controller.js';
import { TrackController } from './http/rest/controller/track.controller.js';
import { MediaLinkSigner } from './http/rest/media/media-link.signer.js';
import { PrismaService } from './persistence/prisma/prisma.service.js';
import { AccountMailer } from './mail/account.mailer.js';
import { createMailOptions } from './mail/mail.config.js';
import { PrismaEmailTokenStore } from './persistence/auth-store/prisma-email-token.store.js';
import { PrismaResetCodeStore } from './persistence/auth-store/prisma-reset-code.store.js';
import { PrismaRefreshTokenStore } from './persistence/auth-store/prisma-refresh-token.store.js';
import { AudioRepository } from './persistence/repository/audio.repository.js';
import { TrackRepository } from './persistence/repository/track.repository.js';
import { UserRepository } from './persistence/repository/user.repository.js';
import { AudioMetadataService } from './persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from './persistence/storage/media-storage.service.js';
import { createStorageOptions } from './persistence/storage/storage.config.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Attempt limits (src/auth/throttler.config.ts). Imported before AuthenticationModule: the
    // per-IP guard then runs before authentication, so guessed tokens count too.
    ThrottlerModule.forRoot(throttlerOptions),
    // Sign-in by email and password: hashing, JWT and refresh tokens. Its global guard makes every
    // route require a signed-in user unless it is marked `@Public()`. See src/auth.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createAuthenticationOptions,
    }),
    // Account emails over SMTP (Mailpit in development), see src/mail.
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createMailOptions,
    }),
    // Audio files and covers live in MinIO (S3-compatible), see persistence/storage.
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createStorageOptions,
    }),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: OBSERVE_SERVICE_ID,
      // Request bodies are not captured (Observe's default); these keys are masked wherever they appear.
      redaction: { keys: OBSERVE_REDACTED_KEYS },
    }),
  ],
  controllers: [
    AuthController,
    MeController,
    TrackController,
    MediaController,
    MediaPlayerController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: IpThrottlerGuard },
    PrismaService,
    MediaLinkSigner,
    MediaStorageService,
    MediaPlayerService,
    TrackRepository,
    AudioRepository,
    AudioMetadataService,
    TrackManagementService,
    UserRepository,
    PrismaRefreshTokenStore,
    PrismaEmailTokenStore,
    PrismaResetCodeStore,
    AccountMailer,
    AppEmailVerificationHandler,
    AppPasswordResetHandler,
    AuthStorageRegistrar,
    JwtAuth,
    AccountService,
  ],
})
export class AppModule {}

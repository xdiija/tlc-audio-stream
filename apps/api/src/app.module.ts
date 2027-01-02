import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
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
import { TrackManagementService } from './core/service/track-management.service.js';
import { YoutubeImportService } from './core/service/youtube-import.service.js';
import { YoutubeSource } from './core/port/youtube-source.js';
import { YtDlpYoutubeSource } from './youtube/yt-dlp-youtube.source.js';
import {
  OBSERVE_REDACTED_KEYS,
  OBSERVE_SERVICE_ID,
  skipObserveInstrumentation,
} from './observe.config.js';
import { AuthController } from './http/rest/controller/auth.controller.js';
import { MediaController } from './http/rest/controller/media.controller.js';
import { MeController } from './http/rest/controller/me.controller.js';
import { TrackController } from './http/rest/controller/track.controller.js';
import { MediaLinkSigner } from './http/rest/media/media-link.signer.js';
import { PrismaService } from './persistence/prisma/prisma.service.js';
import { AccountMailer } from './mail/account.mailer.js';
import { createMailOptions } from './mail/mail.config.js';
import { PrismaEmailTokenStore } from './persistence/auth-store/prisma-email-token.store.js';
import { PrismaResetCodeStore } from './persistence/auth-store/prisma-reset-code.store.js';
import { PrismaRefreshTokenStore } from './persistence/auth-store/prisma-refresh-token.store.js';
import { RefreshCookie } from './http/rest/auth/refresh-cookie.js';
import { TrackRepository } from './persistence/repository/track.repository.js';
import { UserRepository } from './persistence/repository/user.repository.js';
import { AudioMetadataService } from './persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from './persistence/storage/media-storage.service.js';
import { createStorageOptions } from './persistence/storage/storage.config.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule({
  skipInstrumentation: skipObserveInstrumentation,
});

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // The one-minute sweep of stale YouTube imports (YoutubeImportService).
    ScheduleModule.forRoot(),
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
    // Audio files live in MinIO (S3-compatible), see persistence/storage.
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
  controllers: [AuthController, MeController, TrackController, MediaController],
  providers: [
    { provide: APP_GUARD, useClass: IpThrottlerGuard },
    PrismaService,
    MediaLinkSigner,
    MediaStorageService,
    TrackRepository,
    AudioMetadataService,
    TrackManagementService,
    YoutubeImportService,
    // yt-dlp and ffmpeg (src/youtube); the e2e tests replace it with a fake.
    { provide: YoutubeSource, useClass: YtDlpYoutubeSource },
    UserRepository,
    PrismaRefreshTokenStore,
    RefreshCookie,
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

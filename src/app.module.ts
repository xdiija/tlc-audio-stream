import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { StorageModule } from '@nestjs/storage';
import { MediaPlayerService } from './core/service/media-player.service.js';
import { TrackManagementService } from './core/service/track-management.service.js';
import { OBSERVE_SERVICE_ID } from './observe.config.js';
import { MediaPlayerController } from './http/rest/controller/media-player.controller.js';
import { TrackController } from './http/rest/controller/track.controller.js';
import { PrismaService } from './persistence/prisma/prisma.service.js';
import { AudioRepository } from './persistence/repository/audio.repository.js';
import { TrackRepository } from './persistence/repository/track.repository.js';
import { AudioMetadataService } from './persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from './persistence/storage/media-storage.service.js';
import { createStorageOptions } from './persistence/storage/storage.config.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
    }),
  ],
  controllers: [TrackController, MediaPlayerController],
  providers: [
    PrismaService,
    MediaStorageService,
    MediaPlayerService,
    TrackRepository,
    AudioRepository,
    AudioMetadataService,
    TrackManagementService,
  ],
})
export class AppModule {}

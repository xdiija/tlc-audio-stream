import type { ConfigService } from '@nestjs/config';

/** Where the two programs an import runs live (README "YouTube import"). */
export interface YoutubeToolsConfig {
  ytDlpPath: string;
  ffmpegPath: string;
}

export function readYoutubeToolsConfig(
  config: ConfigService,
): YoutubeToolsConfig {
  return {
    ytDlpPath: config.get<string>('YT_DLP_PATH') || 'yt-dlp',
    ffmpegPath: config.get<string>('FFMPEG_PATH') || 'ffmpeg',
  };
}

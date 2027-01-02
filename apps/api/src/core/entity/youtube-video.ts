const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_URL_LENGTH = 2048;
const WATCH_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);
const SHORTS_HOSTS = new Set(['youtube.com', 'www.youtube.com']);

/**
 * The id of the single YouTube video `url` names, or `undefined` for anything else (IMP-05,
 * IMP-06). Only this id ever reaches the YouTube source, never the URL itself (N3).
 */
export function parseYoutubeVideoId(url: unknown): string | undefined {
  if (typeof url !== 'string' || url.length > MAX_URL_LENGTH) {
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return undefined;
  }
  if (parsed.username || parsed.password || parsed.port) {
    return undefined;
  }
  const host = parsed.hostname.toLowerCase();
  let id: string | undefined;
  if (WATCH_HOSTS.has(host) && parsed.pathname === '/watch') {
    // `list`, `t`, `si` and the like are ignored: only the video `v` is imported.
    const ids = parsed.searchParams.getAll('v');
    id = ids.length === 1 ? ids[0] : undefined;
  } else if (SHORTS_HOSTS.has(host)) {
    id = /^\/shorts\/([^/]+)$/.exec(parsed.pathname)?.[1];
  } else if (host === 'youtu.be') {
    id = /^\/([^/]+)$/.exec(parsed.pathname)?.[1];
  }
  return id !== undefined && VIDEO_ID.test(id) ? id : undefined;
}

/** The only URL the YouTube source is given: built here from a checked id. */
export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

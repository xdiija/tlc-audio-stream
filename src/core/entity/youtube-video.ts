const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_URL_LENGTH = 2048;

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
  const host = parsed.hostname.toLowerCase();
  if (host === 'www.youtube.com' && parsed.pathname === '/watch') {
    const ids = parsed.searchParams.getAll('v');
    return ids.length === 1 && VIDEO_ID.test(ids[0]) ? ids[0] : undefined;
  }
  return undefined;
}

/** The only URL the YouTube source is given: built here from a checked id. */
export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

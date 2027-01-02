#!/usr/bin/env node
// A stand-in for yt-dlp in src/youtube/yt-dlp-youtube.source.spec.ts. FAKE_YT_DLP picks what it
// does; FAKE_ARGS_FILE, when set, receives its arguments as JSON.
import { createReadStream, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (process.env.FAKE_ARGS_FILE) {
  writeFileSync(process.env.FAKE_ARGS_FILE, JSON.stringify(args));
}
if (args[0] === '--version') {
  console.log('2026.12.12');
  process.exit(0);
}
const mode = process.env.FAKE_YT_DLP ?? 'ok';
const info = args.includes('-J');

if (mode === 'hang') {
  setInterval(() => {}, 1000);
} else if (mode === 'unavailable') {
  process.stderr.write('ERROR: [youtube] aaaaaaaaaaa: This video is unavailable\n');
  process.exit(1);
} else if (mode === 'rate-limited') {
  process.stderr.write(
    "ERROR: [youtube] jNQXAC9IVRw: This content isn't available, try again later.\n",
  );
  process.exit(1);
} else if (mode === 'not-json' && info) {
  process.stdout.write('not json');
} else if (mode === 'huge-info' && info) {
  const block = 'x'.repeat(1024 * 1024);
  for (let i = 0; i < 20; i++) process.stdout.write(block);
} else if (info) {
  process.stdout.write(
    JSON.stringify({
      id: 'jNQXAC9IVRw',
      title: process.env.FAKE_TITLE ?? 'Me at the zoo',
      channel: 'jawed',
      uploader: 'jawed-uploader',
      duration: 19,
      live_status: process.env.FAKE_LIVE_STATUS ?? 'not_live',
      availability: process.env.FAKE_AVAILABILITY ?? 'public',
    }),
  );
} else {
  // The "downloaded" audio: the file FAKE_AUDIO names, written to stdout.
  createReadStream(process.env.FAKE_AUDIO).pipe(process.stdout);
}

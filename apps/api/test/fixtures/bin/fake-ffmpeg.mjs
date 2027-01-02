#!/usr/bin/env node
// A stand-in for ffmpeg: copies stdin to stdout, or fails when FAKE_FFMPEG=fail.
if (process.argv[2] === '-version') {
  console.log('ffmpeg version 7.0.2-fake');
  process.exit(0);
}
if (process.env.FAKE_FFMPEG === 'fail') {
  process.stdin.resume();
  process.stdin.on('end', () => {
    process.stderr.write('pipe:0: Invalid data found when processing input\n');
    process.exit(1);
  });
} else {
  process.stdin.pipe(process.stdout);
}

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fixturesDir } from './tests/helpers.ts';

/** Small media to upload, made with ffmpeg (the studio needs it anyway for thumbnails and posters) */
export default function globalSetup() {
  const dir = fixturesDir();
  fs.mkdirSync(dir, { recursive: true });
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  ff('-f', 'lavfi', '-i', 'testsrc2=size=320x240', '-frames:v', '1', `${dir}/e2e-photo.png`);
  ff('-f', 'lavfi', '-i', 'mandelbrot=size=256x256', '-frames:v', '1', `${dir}/e2e-cast.png`);
  // H.264 + AAC with the index up front: what browsers play straight from a Range request
  ff(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=3'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=3'],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart'],
    `${dir}/e2e-clip.mp4`,
  );
}

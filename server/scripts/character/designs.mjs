import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { setupRender } from '../../src/render.js';
globalThis.Path2D = Path2D;
const require = createRequire(import.meta.url);
await setupRender();
const C = require('../../../web/js/character.js');
const styles = [['nuroniy', '1. Nuroniy'], ['shirin', '2. Shirin'], ['naqsh', '3. Naqsh']];
const SEG = 4, fps = 30;
/* "Assalomu alaykum, Madina!" as mouth shapes, one every 0.1 s */
const seq = 'a e a e o m u - a e a i e u m - - m a e i e a a - smile smile'.split(' ');
const c = createCanvas(720, 1280), ctx = c.getContext('2d');
const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '/tmp/char/qorbobo-3-designs.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
for (const [style, label] of styles) {
  for (let i = 0; i < SEG * fps; i++) {
    const t = i / fps;
    const k = Math.floor((t - 0.5) / 0.1);
    const sh = t < 0.5 || k >= seq.length ? null : seq[k];
    const pose = {
      t, breath: t * 0.45, wave: t * 7, tilt: Math.sin(t * 1.3) * 0.5,
      blink: (t > 1.4 && t < 1.55) || (t > 3.3 && t < 3.42) ? 1 : 0,
      look: Math.sin(t * 0.9) * 0.4, brow: t > 1.6 && t < 2.6 ? 1 : 0,
      shape: sh && sh !== '-' ? sh : 'rest', mouth: 0,
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    C.draw(ctx, style, pose);
    const g = ctx.createLinearGradient(0, 1060, 0, 1280); g.addColorStop(0, 'rgba(10,12,40,0)'); g.addColorStop(1, 'rgba(10,12,40,0.7)');
    ctx.fillStyle = g; ctx.fillRect(0, 1060, 720, 220);
    ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = '600 44px Onest'; ctx.fillText(label, 360, 1220);
    const buf = await c.encode('jpeg', 88);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log('done');

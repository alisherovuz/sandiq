/* Draws all six looks side by side: node scripts/character/sheet.mjs out.jpg [poseJson] */
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { setupRender } from '../../src/render.js';
globalThis.Path2D = Path2D;
const require = createRequire(import.meta.url);
await setupRender();
const C = require('../../../web/js/character.js');
const [out = '/tmp/char/sheet.jpg', poseJson = '{}', only = ''] = process.argv.slice(2);
const looks = only ? only.split(',') : C.ORDER;
const sc = 0.5, cw = 720 * sc, ch = 1280 * sc, pad = 12;
const sheet = createCanvas(looks.length * (cw + pad) + pad, ch + pad * 2);
const sx = sheet.getContext('2d'); sx.fillStyle = '#F3F4F7'; sx.fillRect(0, 0, sheet.width, sheet.height);
const c = createCanvas(720, 1280), ctx = c.getContext('2d');
for (let i = 0; i < looks.length; i++) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  C.draw(ctx, looks[i], Object.assign({ t: 1.2, arm: 1, wave: 0.5, breath: 0, shape: 'a', open: 0.8, smile: 0.3, glow: 0.4, lang: 'uz' }, JSON.parse(poseJson)));
  sx.drawImage(c, pad + i * (cw + pad), pad, cw, ch);
}
await fs.mkdir('/tmp/char', { recursive: true });
await fs.writeFile(out, await sheet.encode('jpeg', 88));

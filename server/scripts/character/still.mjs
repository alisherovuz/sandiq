import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { setupRender } from '../../src/render.js';
globalThis.Path2D = Path2D;
const require = createRequire(import.meta.url);
await setupRender();
delete require.cache[require.resolve('../../../web/js/character.js')];
const C = require('../../../web/js/character.js');
const [style = 'nuroniy', out = '/tmp/char/a.png', poseJson = '{}'] = process.argv.slice(2);
const pose = JSON.parse(poseJson);
const c = createCanvas(720, 1280); const ctx = c.getContext('2d');
C.draw(ctx, style, pose);
if (pose.text !== false) {
  ctx.fillStyle = 'rgba(10,12,40,0)';
  const g = ctx.createLinearGradient(0, 1000, 0, 1280); g.addColorStop(0, 'rgba(10,12,40,0)'); g.addColorStop(1, 'rgba(10,12,40,0.75)');
  ctx.fillStyle = g; ctx.fillRect(0, 1000, 720, 280);
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = '500 50px Caveat'; ctx.fillText('Assalomu alaykum,', 360, 1150);
  ctx.fillStyle = '#F6CF6A'; ctx.font = '700 104px Caveat'; ctx.fillText('Madina!', 360, 1240);
}
await fs.mkdir('/tmp/char', { recursive: true });
await fs.writeFile(out, await c.encode('png'));

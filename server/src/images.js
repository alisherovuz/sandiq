/* Pictures the bot sends: the /start banner with the person's own chest, and the grid of letter designs. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { makeAnimation, setupRender } from './render.js';
import { say } from './texts.js';

const require = createRequire(import.meta.url);
const Chest = require('../../web/js/chest.js');
const Anim = require('../../web/js/anim.js');
const Char = require('../../web/js/character.js');

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

export const daysLeft = (now, unlockAt) => Math.max(0, Math.ceil((unlockAt - now) / 86400e3));
export const countState = (n, open) => (open ? 'open' : n >= 5 ? 'full' : n > 0 ? 'ajar' : 'shut');

/* 1280 x 720, daylight, the person's chest on the right. key: what makes two banners identical. */
export function bannerKey({ skin, count, open, days, lang }) {
  return ['banner2', skin, countState(count, open), open ? 0 : Math.min(count, 99), days, lang].join(':');
}

export async function bannerJpeg({ skin, count, open, days, lang }) {
  await setupRender();
  const W = 1280, H = 720;
  const c = createCanvas(W, H), x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#B9D0E8'); sky.addColorStop(0.62, '#E9EFF6'); sky.addColorStop(1, '#F7F5F1');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  const sun = x.createRadialGradient(1040, 120, 0, 1040, 120, 520); sun.addColorStop(0, 'rgba(255,240,210,0.95)'); sun.addColorStop(1, 'rgba(255,240,210,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, H);
  const r = rng(4);
  x.fillStyle = '#FFFFFF';
  for (let i = 0; i < 90; i++) { x.globalAlpha = 0.35 + r() * 0.6; x.beginPath(); x.arc(r() * W, r() * H * 0.85, 1.5 + r() * 4, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 1;
  x.fillStyle = '#FFFFFF';
  x.beginPath(); x.moveTo(0, 600); x.bezierCurveTo(360, 560, 760, 640, 1280, 580); x.lineTo(1280, H); x.lineTo(0, H); x.fill();
  x.fillStyle = 'rgba(160,185,215,0.45)';
  x.beginPath(); x.moveTo(0, 650); x.bezierCurveTo(420, 610, 820, 690, 1280, 640); x.lineTo(1280, H); x.lineTo(0, H); x.fill();

  const svg = Chest.svg(skin, { count, open, static: true, width: 560, id: 'bn' });
  const chest = await loadImage(Buffer.from(svg));
  x.drawImage(chest, 680, 40, 560, 644);

  /* letter count as a wax seal on the chest */
  if (count > 0) {
    const cx = 1150, cy = 470;
    x.fillStyle = 'rgba(30,20,30,0.25)'; x.beginPath(); x.arc(cx + 4, cy + 8, 62, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#C9253A'; x.beginPath(); for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, rad = i % 2 ? 58 : 64; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } x.closePath(); x.fill();
    x.fillStyle = '#FFF6E5'; x.textAlign = 'center'; x.font = `600 ${count > 99 ? 34 : 46}px Onest`; x.fillText(String(Math.min(count, 999)), cx, cy + 8);
    x.font = '500 17px Onest'; x.fillText(say(lang, 'banner.count', { n: count }).replace(/^\d+\s*/, ''), cx, cy + 32);
  }

  x.textAlign = 'left';
  x.fillStyle = '#1E1C24'; x.font = '120px Prata'; x.fillText('Sandiq', 78, 196);
  x.fillStyle = '#3E4250'; x.font = '500 36px Onest'; x.fillText(say(lang, 'banner.sub'), 82, 262);
  /* what the bot does: four lines, each with its own colour, the last one marked as coming soon */
  const dots = ['#C9253A', '#1E8A5A', '#1C4FA0', '#8A8FA0'];
  say(lang, 'banner.items').forEach((item, i) => {
    const y = 330 + i * 46;
    const soon = i === 3;
    x.fillStyle = dots[i]; x.beginPath(); x.arc(96, y - 11, 9, 0, Math.PI * 2); x.fill();
    x.fillStyle = soon ? '#6B7080' : '#1E1C24'; x.font = '600 32px Onest'; x.fillText(item, 120, y);
    if (soon) {
      const w = x.measureText(item).width;
      const tag = say(lang, 'banner.soon');
      x.font = '600 22px Onest';
      const tw = x.measureText(tag).width + 26;
      x.fillStyle = '#FFFFFF'; rr(x, 134 + w, y - 30, tw, 36, 18); x.fill();
      x.fillStyle = '#6B7080'; x.fillText(tag, 147 + w, y - 5);
    }
  });
  let px = 84;
  const pill = (text, bg, fg) => {
    x.font = '600 28px Onest';
    const w = x.measureText(text).width + 48;
    x.fillStyle = bg; rr(x, px, 520, w, 58, 29); x.fill();
    x.fillStyle = fg; x.fillText(text, px + 24, 559);
    px += w + 14;
  };
  pill(say(lang, 'pill.app'), '#1E1C24', '#FFFFFF');
  pill(days > 0 ? say(lang, 'pill.days', { n: days }) : say(lang, 'pill.today'), '#C9253A', '#FFFFFF');
  return c.encode('jpeg', 90);
}

/* 3 x 2 grid of the six letter designs, each at its last frame, with name and price. */
export async function designGridJpeg(lang, names, prices) {
  const env = await setupRender();
  const ids = Object.keys(Anim.DESIGNS).filter((k) => !Anim.DESIGNS[k].hidden);
  const tw = 360, th = 640, pad = 24;
  const W = tw * 3 + pad * 4, H = th * 2 + pad * 3 + 2 * 70;
  const c = createCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#F3F4F7'; x.fillRect(0, 0, W, H);
  const sample = { uz: ['Madina', 'Nurbek', "Yangi yiling muborak! 2026-yilda yonimda bo'lganing uchun rahmat. 2027-yil senga faqat quvonch olib kelsin!"], ru: ['Мадина', 'Нурбек', 'С Новым годом! Спасибо, что был рядом в 2026 году. Пусть 2027 год принесёт тебе только радость!'], en: ['Madina', 'Nurbek', 'Happy New Year! Thank you for being there in 2026. May 2027 bring you only joy!'] }[lang] || [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const a = await makeAnimation({ type: 'letter', data: { design: id, to: sample[0], from: sample[1], greeting: sample[0] + ',', text: sample[2] } });
    const f = createCanvas(Anim.W, Anim.H);
    a.draw(f.getContext('2d'), a.duration - 2.3, { noMark: true });
    const col = i % 3, row = Math.floor(i / 3);
    const ox = pad + col * (tw + pad), oy = pad + row * (th + pad + 70);
    x.save(); rr(x, ox, oy, tw, th, 22); x.clip(); x.drawImage(f, ox, oy, tw, th); x.restore();
    x.fillStyle = '#1E1C24'; x.font = '600 30px Onest'; x.textAlign = 'left'; x.fillText(`${i + 1}. ${names[id]}`, ox + 6, oy + th + 44);
    x.textAlign = 'right'; x.fillStyle = prices[id] ? '#C9253A' : '#1E8A5A'; x.font = '600 26px Onest'; x.fillText(prices[id] || '', ox + tw - 6, oy + th + 44);
  }
  return c.encode('jpeg', 88);
}

/* The picture that goes with a shared chest link: 1200 x 900, the chest, the owner's name, the seal count. */
export async function shareCardJpeg({ name, skin, count, lang }) {
  await setupRender();
  const W = 1200, H = 900;
  const c = createCanvas(W, H), x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#B9D0E8'); sky.addColorStop(0.6, '#EAF0F7'); sky.addColorStop(1, '#F7F5F1');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  const sun = x.createRadialGradient(600, 300, 0, 600, 300, 560); sun.addColorStop(0, 'rgba(255,240,210,0.9)'); sun.addColorStop(1, 'rgba(255,240,210,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, H);
  const r = rng(9);
  x.fillStyle = '#FFFFFF';
  for (let i = 0; i < 110; i++) { x.globalAlpha = 0.35 + r() * 0.6; x.beginPath(); x.arc(r() * W, r() * H * 0.8, 1.5 + r() * 4, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 1;
  x.beginPath(); x.moveTo(0, 760); x.bezierCurveTo(360, 720, 800, 800, 1200, 740); x.lineTo(1200, H); x.lineTo(0, H); x.fill();
  const svg = Chest.svg(skin, { count, open: false, static: true, width: 643, id: 'sh' });
  const chest = await loadImage(Buffer.from(svg));
  x.drawImage(chest, 279, 84, 643, 740);
  if (count > 0) {
    const cx = 822, cy = 572;
    x.fillStyle = 'rgba(30,20,30,0.25)'; x.beginPath(); x.arc(cx + 4, cy + 8, 54, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#C9253A'; x.beginPath(); for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, rad = i % 2 ? 50 : 56; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } x.closePath(); x.fill();
    x.fillStyle = '#FFF6E5'; x.textAlign = 'center'; x.font = `600 ${count > 99 ? 30 : 42}px Onest`; x.fillText(String(Math.min(count, 999)), cx, cy + 14);
  }
  x.textAlign = 'center';
  const title = say(lang, 'share.title', { name });
  let size = 112;
  x.font = `700 ${size}px Caveat`;
  while (x.measureText(title).width > 1080 && size > 60) { size -= 6; x.font = `700 ${size}px Caveat`; }
  x.fillStyle = '#1E1C24'; x.fillText(title, W / 2, 150);
  x.fillStyle = '#3E4250'; x.font = '500 38px Onest'; x.fillText(say(lang, 'share.sub'), W / 2, 214);
  x.font = '600 26px Onest';
  const tag = say(lang, 'pill.app'); const tw = x.measureText(tag).width + 44;
  x.fillStyle = '#1E1C24'; rr(x, W / 2 - tw / 2, 822, tw, 50, 25); x.fill();
  x.fillStyle = '#FFFFFF'; x.fillText(tag, W / 2, 856);
  return c.encode('jpeg', 88);
}

/* The six Qorbobo looks in a 3 x 2 grid with their names, for picking one in the chat. */
export async function lookGridJpeg(lang, names) {
  await setupRender();
  const tw = 320, th = 569, pad = 20, lab = 58;
  const W = tw * 3 + pad * 4, H = (th + lab) * 2 + pad * 3;
  const c = createCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#F3F4F7'; x.fillRect(0, 0, W, H);
  const f = createCanvas(Char.W, Char.H), fx = f.getContext('2d');
  Char.ORDER.forEach((look, i) => {
    fx.setTransform(1, 0, 0, 1, 0, 0);
    Char.draw(fx, look, { t: 1.2, arm: 1, wave: 0.6, shape: 'smile', smile: 0.5, glow: 0.5, breath: 0, lang });
    const col = i % 3, row = Math.floor(i / 3);
    const ox = pad + col * (tw + pad), oy = pad + row * (th + lab + pad);
    x.save(); rr(x, ox, oy, tw, th, 22); x.clip(); x.drawImage(f, ox, oy, tw, th); x.restore();
    x.fillStyle = '#1E1C24'; x.font = '600 30px Onest'; x.textAlign = 'left'; x.fillText(`${i + 1}. ${names[look] || look}`, ox + 6, oy + th + 42);
  });
  return c.encode('jpeg', 86);
}

export const publicFile = (p) => path.resolve(p);

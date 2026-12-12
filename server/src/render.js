/* Turns the mini app's animations (web/js/anim.js) into MP4 files: the same drawing code, frame by frame, into ffmpeg. */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { createCanvas, GlobalFonts, loadImage, ImageData, Path2D } from '@napi-rs/canvas';

/* the code-drawn Qorbobo builds his shapes with Path2D, as in the browser */
if (!globalThis.Path2D) globalThis.Path2D = Path2D;
import { musicWav } from './music.js';

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const WEB = path.resolve(here, '../../web');
const Anim = require(path.join(WEB, 'js/anim.js'));

let ready = null;
export async function setupRender() { return setup(); }
async function setup() {
  if (ready) return ready;
  ready = (async () => {
    const reg = (file, name) => GlobalFonts.registerFromPath(file, name);
    for (const f of ['caveat-latin-wght-normal.woff2', 'caveat-latin-ext-wght-normal.woff2', 'caveat-cyrillic-wght-normal.woff2']) reg(path.join(WEB, 'fonts', f), 'Caveat');
    for (const f of ['prata-latin-400-normal.woff2', 'prata-cyrillic-400-normal.woff2']) reg(path.join(WEB, 'fonts', f), 'Prata');
    for (const w of [500, 600, 700]) for (const sub of ['latin', 'cyrillic']) reg(path.resolve(here, `../assets/fonts/onest-${sub}-${w}-normal.woff2`), 'Onest');
    const qorbobo = await loadImage(await fs.readFile(path.join(WEB, 'img/qorbobo.jpg')));
    return { makeCanvas: (w, h) => createCanvas(Math.max(1, w), Math.max(1, h)), images: { qorbobo }, fonts: { hand: 'Caveat', serif: 'Prata', ui: 'Onest' } };
  })();
  return ready;
}

export async function makeAnimation(job, extraImages) {
  const env = await setup();
  const e = Object.assign({}, env, { images: Object.assign({}, env.images, extraImages || {}) }); /* each animation gets its own sprite cache slot */
  return job.type === 'qorbobo' ? Anim.qorbobo(job.data, e) : Anim.letter(job.data, e);
}

/* Decodes a talking clip frame by frame into a canvas the animation draws from. */
async function talkSource(file, fps) {
  const probe = await new Promise((res, rej) => {
    const p = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]);
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', (c) => (c === 0 ? res(out.trim()) : rej(new Error('ffprobe failed'))));
  });
  const [iw, ih] = probe.split(',').map(Number);
  const w = 720, h = Math.max(2, Math.round((720 * ih) / iw / 2) * 2);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const size = w * h * 4;
  const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let chunks = [], have = 0, ended = false, waiting = null;
  ff.stdout.on('data', (d) => { chunks.push(d); have += d.length; if (have > size * 4) ff.stdout.pause(); if (waiting) { const w2 = waiting; waiting = null; w2(); } });
  ff.stdout.on('end', () => { ended = true; if (waiting) { const w2 = waiting; waiting = null; w2(); } });
  async function next() {
    while (have < size && !ended) { ff.stdout.resume(); await new Promise((r) => { waiting = r; }); }
    if (have < size) return null;
    const all = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const frame = all.subarray(0, size);
    const rest = all.subarray(size);
    chunks = rest.length ? [rest] : []; have = rest.length;
    if (have < size * 2) ff.stdout.resume();
    return frame;
  }
  return {
    canvas,
    async advance() {
      const f = await next();
      if (f) ctx.putImageData(new ImageData(new Uint8ClampedArray(f.buffer, f.byteOffset, f.length), w, h), 0, 0);
    },
    close() { try { ff.kill('SIGKILL'); } catch { /* done */ } },
  };
}

/* One still frame as JPEG (for previews and tests). */
export async function frameJpeg(job, t, quality = 88) {
  const a = await makeAnimation(job);
  const c = createCanvas(Anim.W, Anim.H);
  a.draw(c.getContext('2d'), t);
  return c.encode('jpeg', quality);
}

/* What Qorbobo says in each video, for a voice service. Delay: seconds after the start. */
const SPEECH = {
  uz: { ism: (n) => [`Assalomu alaykum, ${n}! Men Qorboboman. Men seni taniyman. Yangi yiling muborak!`, 0.8], guvohnoma: (n) => [`${n}, sen bu yil eng yaxshi bola bo'lding. Mana senga mening guvohnomam!`, 1.4], sovga: (n) => [`${n}, sovg'ang yo'lda! Yangi yiling muborak!`, 1.0], xat: (n, text) => [`Aziz ${n}! ${text}`, 2.6] },
  ru: { ism: (n) => [`Здравствуй, ${n}! Я Корбобо. Я тебя знаю. С Новым годом!`, 0.8], guvohnoma: (n) => [`${n}, в этом году ты был самым хорошим. Вот тебе моя грамота!`, 1.4], sovga: (n) => [`${n}, твой подарок уже в пути! С Новым годом!`, 1.0], xat: (n, text) => [`Дорогой ${n}! ${text}`, 2.6] },
  en: { ism: (n) => [`Hello, ${n}! I am Qorbobo. I know you. Happy New Year!`, 0.8], guvohnoma: (n) => [`${n}, you were the best child this year. Here is my certificate for you!`, 1.4], sovga: (n) => [`${n}, your gift is on its way! Happy New Year!`, 1.0], xat: (n, text) => [`Dear ${n}! ${text}`, 2.6] },
};
export function speechFor(job) {
  if (job.type !== 'qorbobo') return null;
  const L = SPEECH[job.data.lang] || SPEECH.uz;
  const f = L[job.data.kind];
  if (!f) return null;
  const letter = job.data.kind === 'xat' ? Anim.letterTextFor(job.data) : '';
  const [text, delay] = f(job.data.name, letter);
  return { text, delay, lang: job.data.lang || 'uz' };
}

/* Asks the voice service for speech. Contract: POST { text, lang, voice } -> audio bytes (mp3 or wav). Any problem: no voice. */
export async function fetchVoice(url, speech, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  if (!url || !speech) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: speech.text, lang: speech.lang, voice: 'qorbobo' }) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 1000 ? buf : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* Render the whole animation to an MP4 file. Returns { file, seconds, frames, ms, voiced }. */
export async function renderMp4(job, outFile, { fps = 30, scale = 1, voiceUrl = '', speak = null, fetchImpl } = {}) {
  const started = Date.now();
  const talk = job.talkFile ? await talkSource(job.talkFile, fps) : null;
  const talkLen = talk ? Number(job.data.talk) || 0 : 0;
  if (talk) await talk.advance();
  const a = await makeAnimation(job, talk ? { talk: talk.canvas } : null);
  const seconds = Math.ceil(a.duration * 10) / 10;
  const frames = Math.ceil(seconds * fps);
  const w = Math.round(Anim.W * scale), h = Math.round(Anim.H * scale);
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-r-'));
  const wav = path.join(tmp, 'm.wav');
  await fs.writeFile(wav, musicWav(seconds));
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  const speech = speechFor(job);
  /* the talking character brings its own voice file, already timed to the lips */
  const voiceFile = job.voiceFile && !talk ? job.voiceFile : null;
  const voice = talk || voiceFile || !speech || job.data.look ? null : speak ? await speak(speech) : await fetchVoice(voiceUrl, speech, { fetchImpl });
  const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-i', wav];
  if (voice) {
    const vf = path.join(tmp, 'voice.bin');
    await fs.writeFile(vf, voice);
    const ms = Math.round(speech.delay * 1000);
    args.push('-i', vf, '-filter_complex', `[1:a]volume=0.35[m];[2:a]aresample=44100,adelay=${ms}|${ms},volume=1.5[v];[m][v]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`, '-map', '0:v', '-map', '[a]');
  }
  if (voiceFile) {
    const ms = Math.round((Number(job.data.speech && job.data.speech.start) || 0) * 1000);
    args.push('-i', voiceFile, '-filter_complex', `[1:a]volume=0.28[m];[2:a]aresample=44100,adelay=${ms}|${ms},volume=1.4[v];[m][v]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`, '-map', '0:v', '-map', '[a]');
  }
  if (talk) {
    /* the voice comes from the talking clip itself, so lips and sound stay together */
    args.push('-i', job.talkFile, '-filter_complex', '[1:a]volume=0.3[m];[2:a]aresample=44100,volume=1.3[v];[m][v]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]', '-map', '0:v', '-map', '[a]');
  }
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', outFile);
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d) => { err += d; });
  const done = new Promise((res, rej) => ff.on('close', (code) => (code === 0 ? res() : rej(new Error('ffmpeg: ' + err.slice(-400))))));
  for (let i = 0; i < frames; i++) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (talk && i > 0 && i / fps < talkLen) await talk.advance();
    a.draw(ctx, i / fps);
    const buf = await c.encode('jpeg', 90);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  if (talk) talk.close();
  await fs.rm(tmp, { recursive: true, force: true });
  return { file: outFile, seconds, frames, ms: Date.now() - started, voiced: !!voice || !!talk || !!voiceFile, talked: !!talk || !!voiceFile };
}

/* A small queue so renders never use more than a few cores at once, and the same video is never made twice. */
export function createRenderer({ dir, concurrency = Math.max(1, os.cpus().length - 1), voiceUrl = '', speak = null }) {
  const inflight = new Map();
  const waiting = [];
  let running = 0;
  const pump = () => {
    while (running < concurrency && waiting.length) {
      const { job, file, resolve, reject } = waiting.shift();
      running += 1;
      renderMp4(job, file, { voiceUrl, speak }).then(resolve, reject).finally(() => { running -= 1; inflight.delete(file); pump(); });
    }
  };
  /* with a voice service the same job sounds different, so the key changes too */
  const voiced = !!(voiceUrl || speak);
  const keyOf = (job) => crypto.createHash('sha256').update(JSON.stringify(job) + (voiced && speechFor(job) && !job.talkFile && !job.data.look ? '|voice' : '')).digest('hex').slice(0, 32);
  return {
    keyOf,
    queued: () => waiting.length + running,
    async get(job) {
      const file = path.join(dir, keyOf(job) + '.mp4');
      try { await fs.access(file); return { file, cached: true }; } catch { /* make it */ }
      if (!inflight.has(file)) inflight.set(file, new Promise((resolve, reject) => { waiting.push({ job, file, resolve, reject }); pump(); }));
      const r = await inflight.get(file);
      return Object.assign({ cached: false }, r);
    },
  };
}

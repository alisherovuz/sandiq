import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';
import { renderMp4, speechFor, frameJpeg, createRenderer } from '../src/render.js';
import { bannerJpeg, designGridJpeg } from '../src/images.js';

const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height', '-show_entries', 'format=duration', '-of', 'json', file]).toString());

test('an animated letter becomes a real MP4 with picture and music', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-rt-'));
  const r = await renderMp4({ type: 'letter', data: { design: 'tong', to: 'Madina', from: 'Nurbek', greeting: 'Aziz Madina,', text: "Yangi yiling muborak! 2027-yil senga quvonch olib kelsin." } }, path.join(dir, 'a.mp4'), { fps: 10, scale: 0.5 });
  const p = probe(r.file);
  assert.deepEqual(p.streams.map((s) => s.codec_type).sort(), ['audio', 'video']);
  assert.deepEqual([p.streams.find((s) => s.codec_type === 'video').width, p.streams.find((s) => s.codec_type === 'video').height], [360, 640]);
  assert.ok(Number(p.format.duration) > 8, 'duration ' + p.format.duration);
  assert.equal(r.voiced, false);
});

test('with a voice service, Qorbobo says the child\'s name over the music', async () => {
  const wav = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=2', '-f', 'wav', '-']);
  const asked = [];
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { asked.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wav); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-rt-'));
  try {
    const job = { type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz' } };
    const r = await renderMp4(job, path.join(dir, 'v.mp4'), { fps: 8, scale: 0.4, voiceUrl: 'http://127.0.0.1:' + srv.address().port + '/speak' });
    assert.equal(r.voiced, true);
    assert.deepEqual(asked, [{ text: 'Assalomu alaykum, Soliha! Men Qorboboman. Men seni taniyman. Yangi yiling muborak!', lang: 'uz', voice: 'qorbobo' }]);
    /* the voice is louder than the music box between 0.8 s and 2.8 s */
    const level = (from) => {
      const out = spawnSync('ffmpeg', ['-v', 'info', '-ss', String(from), '-t', '1', '-i', r.file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
      return Number(/mean_volume: (-?[\d.]+) dB/.exec(out)[1]);
    };
    assert.ok(level(1.2) > level(6) + 3, 'voice is audible over the music');
  } finally { srv.close(); }
});

test('a voice function (ElevenLabs without lip sync) is laid over the animated portrait', async () => {
  const wav = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=2', '-f', 'wav', '-']);
  const asked = [];
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-rt-'));
  const r = await renderMp4({ type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz' } }, path.join(dir, 's.mp4'), { fps: 6, scale: 0.3, speak: async (sp) => { asked.push(sp.text); return wav; } });
  assert.equal(r.voiced, true);
  assert.match(asked[0], /^Assalomu alaykum, Soliha!/);
  const q = createRenderer({ dir, concurrency: 1, speak: async () => wav });
  const plain = createRenderer({ dir, concurrency: 1 });
  const job = { type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz' } };
  assert.notEqual(q.keyOf(job), plain.keyOf(job), 'a voiced video is a different file from a silent one');
});

test('a voice service that fails never stops the video', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-rt-'));
  const r = await renderMp4({ type: 'qorbobo', data: { kind: 'sovga', name: 'Ali', lang: 'ru' } }, path.join(dir, 'x.mp4'), { fps: 6, scale: 0.3, voiceUrl: 'http://127.0.0.1:1/nothing' });
  assert.equal(r.voiced, false);
  assert.ok((await fs.stat(r.file)).size > 10000);
  assert.deepEqual(speechFor({ type: 'qorbobo', data: { kind: 'xat', name: 'Ali', lang: 'en' } }).text.startsWith('Dear Ali! I watched you all year.'), true);
  assert.equal(speechFor({ type: 'letter', data: {} }), null);
});

test('the queue makes each video once, even when asked twice at the same time', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-rq-'));
  const q = createRenderer({ dir, concurrency: 1 });
  const job = { type: 'qorbobo', data: { kind: 'guvohnoma', name: 'Madina', lang: 'uz' } };
  const [a, b] = await Promise.all([q.get(job), q.get(job)]);
  assert.equal(a.file, b.file);
  assert.equal((await fs.readdir(dir)).length, 1);
  assert.equal((await q.get(job)).cached, true);
});

test('bot pictures: banner and design grid are real JPEGs; every Qorbobo video draws', async () => {
  const b = await bannerJpeg({ skin: 'adras', count: 12, open: false, days: 19, lang: 'ru' });
  assert.equal(b[0], 0xff); assert.equal(b[1], 0xd8);
  assert.ok(b.length > 40000);
  const g = await designGridJpeg('en', { tong: 'Winter morning', kraft: 'Kraft', adras: 'Adras', rishton: 'Rishton', oltin: 'Gold', anor: 'Pomegranate' }, { rishton: "4 900 so'm" });
  assert.ok(g.length > 60000);
  for (const kind of ['ism', 'guvohnoma', 'sovga', 'xat']) for (const t of [0.5, 5, 9]) assert.ok((await frameJpeg({ type: 'qorbobo', data: { kind, name: 'Мадина', lang: 'ru' } }, t, 60)).length > 5000, kind + ' at ' + t);
});

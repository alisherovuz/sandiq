import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { createTalker } from '../src/talk.js';
import { loadConfig } from '../src/config.js';
import { renderMp4 } from '../src/render.js';

const portrait = fileURLToPath(new URL('../../web/img/qorbobo.jpg', import.meta.url));
/* a stand-in for the lip-sync service's answer: the portrait with a moving "mouth" and a tone */
function fakeTalkingClip(file, seconds = 3) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', portrait, '-f', 'lavfi', '-i', `sine=frequency=220:duration=${seconds}`,
    '-vf', "scale=480:-2,drawbox=x=200:y=330:w=80:h='10+14*abs(sin(t*9))':color=0x00FF00:t=fill", '-t', String(seconds), '-r', '25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  return fs.readFile(file);
}

/* two seconds of a tone that gets louder and softer, so the loudness has a shape */
const tone = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*220*t)*abs(sin(2*PI*1.5*t))':d=2", '-ar', '22050', '-f', 'wav', '-']);

async function rig(env = {}, { failVoice = false } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-talk-'));
  const clip = await fakeTalkingClip(path.join(dir, 'answer.mp4'));
  const config = Object.assign(loadConfig(Object.assign({ BOT_TOKEN: 'x', FAL_KEY: 'fal-secret', VOICE_URL: 'https://voice.test/speak', TALK_FREE_NEW_PER_DAY: '1' }, env)), { now: () => Date.parse('2026-12-20T10:00:00Z') });
  const calls = [];
  let polls = 0;
  const reply = (status, body, type = 'application/json') => new Response(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === 'https://voice.test/speak') return failVoice ? reply(500, 'down', 'text/plain') : reply(200, Buffer.from('ID3fake-mp3'), 'audio/mpeg');
    if (url === 'https://api.elevenlabs.io/v1/voices') return opts.headers['xi-api-key'] === 'el-key' ? reply(200, { voices: [{ voice_id: 'Premade0000000000001', name: 'Rachel' }, { voice_id: 'CloneSandiq000000001', name: 'Sandiq' }] }) : reply(401, { detail: 'bad key' });
    if (url.includes('/with-timestamps')) {
      const letters = [...JSON.parse(opts.body).text];
      return reply(200, { audio_base64: tone.toString('base64'), alignment: { characters: letters, character_start_times_seconds: letters.map((c, i) => i * 0.08), character_end_times_seconds: letters.map((c, i) => (i + 1) * 0.08) } });
    }
    if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) return reply(200, Buffer.alloc(4000, 7), 'audio/mpeg');
    if (url === 'https://queue.fal.run/veed/fabric-1.0') return reply(200, { request_id: 'r1', status_url: 'https://queue.fal.run/s/r1', response_url: 'https://queue.fal.run/r/r1' });
    if (url === 'https://queue.fal.run/s/r1') return reply(200, { status: ++polls < 2 ? 'IN_PROGRESS' : 'COMPLETED' });
    if (url === 'https://queue.fal.run/r/r1') return reply(200, { video: { url: 'https://cdn.fal.test/out.mp4' } });
    if (url === 'https://cdn.fal.test/out.mp4') return reply(200, clip, 'video/mp4');
    return reply(404, 'no');
  };
  const talker = createTalker({ config, dir, fetchImpl, log: { error() {} }, sleep: async () => {} });
  return { talker, calls, dir };
}

test('a talking clip: voice first, then the lip-sync queue, then it is kept on disk by its words', async () => {
  const { talker, calls } = await rig();
  assert.equal(talker.enabled(), true);
  const speech = { lang: 'uz', text: 'Assalomu alaykum, Soliha!' };
  assert.equal(await talker.has(speech), false);
  const a = await talker.clip(speech);
  assert.ok(a.file.endsWith('.mp4'));
  assert.ok(a.seconds > 2.8 && a.seconds < 3.3, 'seconds ' + a.seconds);
  assert.equal(a.cached, false);

  const voice = calls[0];
  assert.deepEqual(JSON.parse(voice.opts.body), { text: 'Assalomu alaykum, Soliha!', lang: 'uz', voice: 'qorbobo' });
  const submit = calls[1];
  assert.equal(submit.url, 'https://queue.fal.run/veed/fabric-1.0');
  assert.equal(submit.opts.headers.authorization, 'Key fal-secret');
  const body = JSON.parse(submit.opts.body);
  assert.match(body.image_url, /^data:image\/jpeg;base64,\/9j\//);
  assert.match(body.audio_url, /^data:audio\/mpeg;base64,/);
  assert.equal(body.resolution, '720p');

  /* the same words again: nothing is paid for twice */
  const n = calls.length;
  const b = await talker.clip(speech);
  assert.equal(b.cached, true);
  assert.equal(b.file, a.file);
  assert.equal(calls.length, n);
  assert.equal(await talker.has(speech), true);
});

test('free videos make only a few new clips a day; paid ones always get theirs; failures fall back quietly', async () => {
  const { talker } = await rig();
  assert.ok(await talker.clip({ lang: 'uz', text: 'Salom, Ali!' }, { free: true }));
  assert.equal(await talker.clip({ lang: 'uz', text: 'Salom, Vali!' }, { free: true }), null, 'the daily cap for new free clips');
  assert.ok(await talker.clip({ lang: 'uz', text: 'Salom, Vali!' }), 'a paid video still gets its clip');

  const broken = await rig({}, { failVoice: true });
  assert.equal(await broken.talker.clip({ lang: 'uz', text: 'Salom!' }), null);

  const off = await rig({ FAL_KEY: '' });
  assert.equal(off.talker.enabled(), false);
  assert.equal(await off.talker.clip({ lang: 'uz', text: 'Salom!' }), null);
});

test('ElevenLabs can be the voice when there is no voice service of our own', async () => {
  const { talker, calls } = await rig({ VOICE_URL: '', ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'Premade0000000000001', TALK_MODEL: 'veed/fabric-1.0', TALK_PARAMS: '{"resolution":"480p"}' });
  assert.ok(await talker.clip({ lang: 'ru', text: 'Здравствуй, Миша!' }));
  assert.equal(calls[0].url, 'https://api.elevenlabs.io/v1/text-to-speech/Premade0000000000001?output_format=mp3_44100_128');
  assert.equal(calls[0].opts.headers['xi-api-key'], 'el-key');
  assert.equal(JSON.parse(calls[0].opts.body).model_id, 'eleven_v3');
  assert.equal(JSON.parse(calls[1].opts.body).resolution, '480p');
});

test('the video opens with the talking clip, its own voice, then the animation follows', async () => {
  const { talker, dir } = await rig();
  const c = await talker.clip({ lang: 'uz', text: 'Assalomu alaykum, Madina!' });
  const r = await renderMp4({ type: 'qorbobo', data: { kind: 'sovga', name: 'Madina', lang: 'uz', talk: c.seconds }, talkFile: c.file }, path.join(dir, 'out.mp4'), { fps: 8, scale: 0.4 });
  assert.equal(r.talked, true);
  assert.ok(r.seconds > c.seconds + 10, 'talk + the gift box: ' + r.seconds);
  const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'json', r.file]).toString());
  assert.deepEqual(p.streams.map((s) => s.codec_type).sort(), ['audio', 'video']);
  /* the green "mouth" of the fake clip is on screen during the talk, and gone afterwards */
  const green = (t) => {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', r.file, '-frames:v', '1', '-vf', 'scale=36:64', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    let n = 0; for (let i = 0; i < raw.length; i += 3) if (raw[i] < 70 && raw[i + 1] > 180 && raw[i + 2] < 70) n += 1;
    return n;
  };
  assert.ok(green(1.5) > 0, 'talking clip visible');
  assert.equal(green(c.seconds + 3), 0, 'animation afterwards');
});

test('a cloned voice can be given by its name, and without lip sync the voice alone is made once per name', async () => {
  const { talker, calls } = await rig({ VOICE_URL: '', FAL_KEY: '', ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'sandiq' });
  assert.equal(talker.enabled(), false, 'no lip sync without a fal.ai key');
  assert.equal(talker.voiceEnabled(), true);
  const a = await talker.speak({ lang: 'uz', text: 'Assalomu alaykum, Soliha!' });
  assert.equal(a.length, 4000);
  assert.deepEqual(calls.map((c) => c.url), ['https://api.elevenlabs.io/v1/voices', 'https://api.elevenlabs.io/v1/text-to-speech/CloneSandiq000000001?output_format=mp3_44100_128']);
  const b = await talker.speak({ lang: 'uz', text: 'Assalomu alaykum, Soliha!' });
  assert.equal(b.length, 4000);
  assert.equal(calls.length, 2, 'the same words are not paid for twice');
  await talker.speak({ lang: 'uz', text: 'Assalomu alaykum, Ali!' });
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/voices')).length, 1, 'the name is looked up once');

  const wrong = await rig({ VOICE_URL: '', ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'nobody' });
  assert.equal(await wrong.talker.speak({ lang: 'uz', text: 'Salom!' }), null, 'an unknown voice name never stops the video');
});

test('the timed voice: letter timings from ElevenLabs and loudness 30 times a second, made once per name', async () => {
  const { talker, calls } = await rig({ VOICE_URL: '', FAL_KEY: '', ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'sandiq' });
  const speech = { lang: 'uz', text: 'Salom, Madinajon!' };
  assert.equal(await talker.hasTimed(speech), false);
  const v = await talker.speakTimed(speech);
  assert.ok(v.seconds > 1.9 && v.seconds < 2.1, 'seconds ' + v.seconds);
  assert.deepEqual(v.alignment.characters.slice(0, 5), ['S', 'a', 'l', 'o', 'm']);
  assert.ok(Math.abs(v.env.length - 60) <= 1, 'one digit per 1/30 s: ' + v.env.length);
  assert.match(v.env, /^[0-9]+$/);
  assert.ok(v.env.includes('9') && /[0-2]/.test(v.env), 'loud and quiet moments: ' + v.env);
  assert.ok(calls.some((c) => c.url === 'https://api.elevenlabs.io/v1/text-to-speech/CloneSandiq000000001/with-timestamps?output_format=mp3_44100_128'));
  const n = calls.length;
  const again = await talker.speakTimed(speech);
  assert.equal(again.cached, true);
  assert.equal(calls.length, n, 'not paid for twice');
  assert.equal(await talker.hasTimed(speech), true);
});

test('a drawn Qorbobo video: he talks with the voice file under him, then the video type follows', async () => {
  const { talker, dir } = await rig({ VOICE_URL: '', FAL_KEY: '', ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'sandiq' });
  const C = (await import('node:module')).createRequire(import.meta.url)('../../web/js/character.js');
  const text = 'Salom, Madinajon!';
  const v = await talker.speakTimed({ lang: 'uz', text });
  const job = { type: 'qorbobo', data: { kind: 'sovga', name: 'Madina', lang: 'uz', look: 'kumush', speech: { start: 0.6, dur: v.seconds, vis: C.visemesFromAlignment(v.alignment, 0.6), env: v.env }, talk: 0.6 + v.seconds + 0.9 } , voiceFile: v.file };
  const r = await renderMp4(job, path.join(dir, 'drawn.mp4'), { fps: 6, scale: 0.3 });
  assert.equal(r.talked, true);
  assert.ok(r.seconds > job.data.talk + 10, 'talk, then the gift box: ' + r.seconds);
  const loud = (from) => Number(/mean_volume: (-?[\d.]+) dB/.exec(require('node:child_process').spawnSync('ffmpeg', ['-v', 'info', '-ss', String(from), '-t', '1', '-i', r.file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1]);
  assert.ok(loud(0.9) > loud(job.data.talk + 4) + 3, 'the voice is heard while he talks');
});

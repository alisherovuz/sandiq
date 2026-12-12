/* Makes Qorbobo talk: text -> voice (your voice service or ElevenLabs) -> lip-synced clip of the Qorbobo portrait (fal.ai).
   Every clip is kept on disk by its exact words, so the same name is paid for only once. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = path.dirname(new URL(import.meta.url).pathname);

export async function mediaSeconds(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]);
  return Math.round(Number(stdout.trim()) * 100) / 100;
}

/* How loud the voice is, 30 times a second, as digits 0..9 (the mouth opens with it). */
export async function loudness(file, fps = 30) {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  const per = Math.round(8000 / fps), n = Math.floor(stdout.length / 2);
  const rms = [];
  for (let i = 0; i < n; i += per) {
    let sum = 0, c = 0;
    for (let j = i; j < Math.min(n, i + per); j++) { const v = stdout.readInt16LE(j * 2) / 32768; sum += v * v; c++; }
    rms.push(Math.sqrt(sum / Math.max(c, 1)));
  }
  const sorted = rms.slice().sort((a, b) => a - b);
  const peak = Math.max(sorted[Math.floor(sorted.length * 0.95)] || 0, 1e-4); /* the 95th percentile, so one loud click does not shrink the rest */
  return rms.map((v) => Math.min(9, Math.round((v / peak) * 9))).join('');
}

export function createTalker({ config, dir, fetchImpl = fetch, log = console, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const talkDir = path.join(dir, 'talk');
  const inflight = new Map();
  const image = config.talkImage || path.resolve(here, '../../web/img/qorbobo.jpg');
  let freeDay = '', freeUsed = 0;

  const voiceEnabled = () => !!(config.voiceUrl || (config.elevenKey && config.elevenVoice));
  const enabled = () => !!config.falKey && voiceEnabled();

  /* ELEVENLABS_VOICE_ID may be the voice's name as shown in ElevenLabs ("sandiq"); it is looked up once */
  let voiceId = /^[A-Za-z0-9]{20}$/.test(config.elevenVoice || '') ? config.elevenVoice : null;
  async function elevenVoiceId() {
    if (voiceId) return voiceId;
    const res = await fetchImpl('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': config.elevenKey } });
    if (!res.ok) throw new Error('ElevenLabs voices answered ' + res.status);
    const want = String(config.elevenVoice).trim().toLowerCase();
    const list = ((await res.json()).voices || []);
    const v = list.find((x) => String(x.name || '').trim().toLowerCase() === want) || list.find((x) => String(x.name || '').toLowerCase().includes(want));
    if (!v) throw new Error('No ElevenLabs voice named "' + config.elevenVoice + '". Voices: ' + list.map((x) => x.name).join(', '));
    voiceId = v.voice_id;
    log.info ? log.info('ElevenLabs voice "' + v.name + '" is ' + voiceId) : null;
    return voiceId;
  }

  /* new clips for free videos are capped per day; clips already made are always used */
  function allowFree() {
    const day = new Date(config.now()).toISOString().slice(0, 10);
    if (day !== freeDay) { freeDay = day; freeUsed = 0; }
    if (freeUsed >= config.talkFreeNewPerDay) return false;
    freeUsed += 1;
    return true;
  }

  async function voice(text, lang) {
    if (config.voiceUrl) {
      const res = await fetchImpl(config.voiceUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, lang, voice: 'qorbobo' }) });
      if (!res.ok) throw new Error('voice service answered ' + res.status);
      return { buf: Buffer.from(await res.arrayBuffer()), mime: res.headers.get('content-type') || 'audio/mpeg' };
    }
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(await elevenVoiceId())}?output_format=mp3_44100_128`;
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', 'xi-api-key': config.elevenKey }, body: JSON.stringify({ text, model_id: config.elevenModel }) });
    if (!res.ok) throw new Error('ElevenLabs answered ' + res.status + ' ' + (await res.text()).slice(0, 200));
    return { buf: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
  }

  /* fal.ai queue: submit, wait, fetch the result, download the video */
  async function lipsync(audio) {
    const img = await fs.readFile(image);
    const body = Object.assign({ image_url: 'data:image/jpeg;base64,' + img.toString('base64'), audio_url: `data:${audio.mime};base64,` + audio.buf.toString('base64') }, config.talkParams);
    const headers = { authorization: 'Key ' + config.falKey, 'content-type': 'application/json' };
    const sub = await fetchImpl(`${config.falQueueUrl}/${config.talkModel}`, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!sub.ok) throw new Error('fal submit ' + sub.status + ' ' + (await sub.text()).slice(0, 300));
    const job = await sub.json();
    const deadline = Date.now() + 6 * 60e3;
    for (;;) {
      const st = await (await fetchImpl(job.status_url, { headers })).json();
      if (st.status === 'COMPLETED') break;
      if (st.status === 'FAILED' || st.error) throw new Error('fal failed: ' + JSON.stringify(st).slice(0, 300));
      if (Date.now() > deadline) throw new Error('fal took too long');
      await sleep(2000);
    }
    const out = await (await fetchImpl(job.response_url, { headers })).json();
    const url = out && out.video && out.video.url;
    if (!url) throw new Error('fal gave no video: ' + JSON.stringify(out).slice(0, 300));
    const vid = await fetchImpl(url);
    if (!vid.ok) throw new Error('video download ' + vid.status);
    return Buffer.from(await vid.arrayBuffer());
  }

  const keyOf = (speech) => crypto.createHash('sha256').update([config.talkModel, JSON.stringify(config.talkParams), config.voiceUrl ? 'v:' + config.voiceUrl : 'e:' + config.elevenVoice + ':' + config.elevenModel, speech.lang, speech.text].join('|')).digest('hex').slice(0, 32);

  /* speech: { text, lang }. free: counts against the daily cap when a new clip is needed. Returns { file, seconds } or null. */
  async function clip(speech, { free = false } = {}) {
    if (!enabled() || !speech) return null;
    const key = keyOf(speech);
    const file = path.join(talkDir, key + '.mp4');
    try { await fs.access(file); return { file, seconds: await mediaSeconds(file), cached: true }; } catch { /* not made yet */ }
    if (inflight.has(key)) return inflight.get(key);
    if (free && !allowFree()) return null;
    const p = (async () => {
      try {
        await fs.mkdir(talkDir, { recursive: true });
        const audio = await voice(speech.text, speech.lang);
        const mp4 = await lipsync(audio);
        const tmp = file + '.part';
        await fs.writeFile(tmp, mp4);
        const seconds = await mediaSeconds(tmp);
        await fs.rename(tmp, file);
        return { file, seconds, cached: false };
      } catch (e) {
        log.error('talking clip failed', e.message);
        return null;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
    return p;
  }

  /* Voice only, for when there is no lip sync: kept on disk by its words, so each name is paid for once. */
  async function speak(speech) {
    if (!voiceEnabled() || !speech) return null;
    const key = crypto.createHash('sha256').update(['voice', config.voiceUrl ? 'v:' + config.voiceUrl : 'e:' + config.elevenVoice + ':' + config.elevenModel, speech.lang, speech.text].join('|')).digest('hex').slice(0, 32);
    const file = path.join(dir, 'voice', key + '.audio');
    try { return await fs.readFile(file); } catch { /* not made yet */ }
    if (inflight.has('s' + key)) return inflight.get('s' + key);
    const p = (async () => {
      try {
        const a = await voice(speech.text, speech.lang);
        if (a.buf.length < 1000) return null;
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, a.buf);
        return a.buf;
      } catch (e) {
        log.error('voice failed', e.message);
        return null;
      } finally {
        inflight.delete('s' + key);
      }
    })();
    inflight.set('s' + key, p);
    return p;
  }

  /* Voice with the timing of every letter, for lip sync. ElevenLabs gives the timings; another voice service
     gives audio only, and the mouth then follows the loudness and the letters spread over the time.
     Kept on disk: <key>.audio and <key>.json. Returns { file, seconds, alignment, env } or null. */
  async function speakTimed(speech, { free = false } = {}) {
    if (!voiceEnabled() || !speech) return null;
    const key = crypto.createHash('sha256').update(['timed', config.voiceUrl ? 'v:' + config.voiceUrl : 'e:' + config.elevenVoice + ':' + config.elevenModel, speech.lang, speech.text].join('|')).digest('hex').slice(0, 32);
    const file = path.join(dir, 'voice', key + '.audio'), meta = path.join(dir, 'voice', key + '.json');
    try { const m = JSON.parse(await fs.readFile(meta, 'utf8')); await fs.access(file); return Object.assign({ file, cached: true }, m); } catch { /* not made yet */ }
    if (inflight.has('t' + key)) return inflight.get('t' + key);
    if (free && !allowFree()) return null;
    const p = (async () => {
      try {
        let buf, alignment = null;
        if (config.voiceUrl) buf = (await voice(speech.text, speech.lang)).buf;
        else {
          const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(await elevenVoiceId())}/with-timestamps?output_format=mp3_44100_128`;
          const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', 'xi-api-key': config.elevenKey }, body: JSON.stringify({ text: speech.text, model_id: config.elevenModel }) });
          if (!res.ok) throw new Error('ElevenLabs answered ' + res.status + ' ' + (await res.text()).slice(0, 200));
          const j = await res.json();
          buf = Buffer.from(j.audio_base64 || '', 'base64');
          alignment = j.alignment || j.normalized_alignment || null;
        }
        if (!buf || buf.length < 1000) throw new Error('the voice came back empty');
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, buf);
        const seconds = await mediaSeconds(file);
        const m = { seconds, alignment, env: await loudness(file) };
        await fs.writeFile(meta, JSON.stringify(m));
        return Object.assign({ file, cached: false }, m);
      } catch (e) {
        log.error('timed voice failed', e.message);
        return null;
      } finally {
        inflight.delete('t' + key);
      }
    })();
    inflight.set('t' + key, p);
    return p;
  }

  const has = async (speech) => { if (!enabled() || !speech) return false; try { await fs.access(path.join(talkDir, keyOf(speech) + '.mp4')); return true; } catch { return false; } };

  /* is the timed voice for these words already made? (then the video comes quickly) */
  const hasTimed = async (speech) => {
    if (!voiceEnabled() || !speech) return false;
    const key = crypto.createHash('sha256').update(['timed', config.voiceUrl ? 'v:' + config.voiceUrl : 'e:' + config.elevenVoice + ':' + config.elevenModel, speech.lang, speech.text].join('|')).digest('hex').slice(0, 32);
    try { await fs.access(path.join(dir, 'voice', key + '.json')); return true; } catch { return false; }
  };

  return { enabled, voiceEnabled, clip, has, keyOf, speak, speakTimed, hasTimed };
}

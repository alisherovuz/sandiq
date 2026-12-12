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

export function createTalker({ config, dir, fetchImpl = fetch, log = console, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const talkDir = path.join(dir, 'talk');
  const inflight = new Map();
  const image = config.talkImage || path.resolve(here, '../../web/img/qorbobo.jpg');
  let freeDay = '', freeUsed = 0;

  const enabled = () => !!config.falKey && !!(config.voiceUrl || config.elevenKey);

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
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.elevenVoice)}?output_format=mp3_44100_128`;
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

  const has = async (speech) => { if (!enabled() || !speech) return false; try { await fs.access(path.join(talkDir, keyOf(speech) + '.mp4')); return true; } catch { return false; } };

  return { enabled, clip, has, keyOf };
}

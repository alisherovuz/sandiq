/* Pictures the mini app sends us: story cards (kept for two hours so Telegram can fetch them) and greeting cards
   (passed straight to the bot, never stored). Only real JPEG files of the exact expected size get through. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomId } from './auth.js';

export function jpegSize(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker >= 0xd0 && marker <= 0xd9) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

export function decodeJpeg(dataUrl, { maxBytes, width, height }) {
  const s = String(dataUrl || '');
  const head = 'data:image/jpeg;base64,';
  if (!s.startsWith(head) || s.length > head.length + Math.ceil(maxBytes * 1.34) + 8) return null;
  const b64 = s.slice(head.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 200 || buf.length > maxBytes) return null;
  const dim = jpegSize(buf);
  if (!dim || dim.width !== width || dim.height !== height) return null;
  return buf;
}

export function createMedia({ dir, baseUrl }) {
  const storyDir = path.join(dir, 'story');
  return {
    dir,
    async saveStory(buf) {
      await fs.mkdir(storyDir, { recursive: true });
      const name = randomId(20) + '.jpg';
      await fs.writeFile(path.join(storyDir, name), buf);
      return baseUrl + '/media/story/' + name;
    },
    /* delete rendered videos older than maxAgeMs; Telegram keeps its own copy by file id */
    async sweepDir(folder, nowMs, maxAgeMs) {
      let removed = 0;
      let names = [];
      try { names = await fs.readdir(folder); } catch { return 0; }
      for (const name of names) {
        if (!/^[a-f0-9]{32}\.mp4$/.test(name)) continue;
        try { const st = await fs.stat(path.join(folder, name)); if (nowMs - st.mtimeMs > maxAgeMs) { await fs.unlink(path.join(folder, name)); removed += 1; } } catch { /* gone */ }
      }
      return removed;
    },
    /* delete story cards older than maxAgeMs */
    async sweep(nowMs, maxAgeMs = 2 * 3600e3) {
      let removed = 0;
      let names = [];
      try { names = await fs.readdir(storyDir); } catch { return 0; }
      for (const name of names) {
        if (!/^[a-z0-9]{20}\.jpg$/.test(name)) continue;
        const file = path.join(storyDir, name);
        try {
          const st = await fs.stat(file);
          if (nowMs - st.mtimeMs > maxAgeMs) { await fs.unlink(file); removed += 1; }
        } catch { /* already gone */ }
      }
      return removed;
    },
  };
}

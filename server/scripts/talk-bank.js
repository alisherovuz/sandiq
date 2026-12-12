/* Makes Qorbobo's talking clip for many names ahead of time, so most children get theirs instantly.
     cd /opt/sandiq/server && sudo -u sandiq node scripts/talk-bank.js scripts/names-uz.txt uz
   Names already made are skipped, so it is safe to run again after adding names. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { createTalker } from '../src/talk.js';
import { TALK } from '../src/texts.js';

const [file, lang = 'uz', parallel = '3'] = process.argv.slice(2);
if (!file) { console.log('usage: node scripts/talk-bank.js <names.txt> [uz|ru|en] [parallel]'); process.exit(1); }
try { process.loadEnvFile('.env'); } catch { /* settings come from the environment */ }
const config = loadConfig();
const talker = createTalker({ config, dir: path.resolve(config.mediaDir) });
if (!talker.enabled()) { console.error('Set FAL_KEY and a voice (VOICE_URL, or ELEVENLABS_API_KEY with ELEVENLABS_VOICE_ID) in .env first.'); process.exit(1); }

const names = [...new Set((await fs.readFile(file, 'utf8')).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')))];
const todo = [];
for (const name of names) if (!(await talker.has({ lang, text: TALK[lang](name) }))) todo.push(name);
const perSecond = /480p/.test(JSON.stringify(config.talkParams)) ? 0.08 : 0.15;
console.log(`${names.length} names, ${names.length - todo.length} ready, ${todo.length} to make. Rough cost with ${config.talkModel}: $${(todo.length * 6 * perSecond).toFixed(0)}`);

let done = 0, failed = 0;
async function worker() {
  while (todo.length) {
    const name = todo.shift();
    const r = await talker.clip({ lang, text: TALK[lang](name) });
    if (r) done += 1; else failed += 1;
    console.log(`${r ? 'ok  ' : 'FAIL'} ${name}${r ? ' ' + r.seconds + 's' : ''}`);
  }
}
await Promise.all(Array.from({ length: Math.max(1, Number(parallel) || 3) }, worker));
console.log(`made ${done}, failed ${failed}`);

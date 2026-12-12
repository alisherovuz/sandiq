/* Start everything: database, HTTP server, bot and the background workers. */
import crypto from 'node:crypto';
import { webhookCallback } from 'grammy';
import { loadConfig } from './config.js';
import { openDb, migrate } from './db.js';
import os from 'node:os';
import path from 'node:path';
import { Bot } from 'grammy';
import { buildApp } from './app.js';
import { buildBot, tgFacade } from './bot.js';
import { createNotifier } from './notify.js';
import { createRenderer } from './render.js';
import { createStudio } from './studio.js';
import { createShop } from './shop.js';
import { createProducer } from './produce.js';
import { createTalker } from './talk.js';

const config = loadConfig();
if (!config.botToken) {
  console.error('BOT_TOKEN is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
if (!config.webUrl) console.warn('WEB_URL is empty: the bot cannot show buttons that open the mini app.');
if (!config.databaseUrl) console.warn('DATABASE_URL is empty: using the built-in single-process database in ' + config.pgliteDir + '. Fine for a trial, not for launch.');

const db = await openDb(config);
await migrate(db);

const bot = new Bot(config.botToken);
const tg = tgFacade(bot);
const talker = createTalker({ config, dir: path.resolve(config.mediaDir) });
if (!talker.voiceEnabled()) console.warn('Qorbobo has no voice yet: set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID (or VOICE_URL). He still waves and smiles, but does not talk.');
else if (config.talkMode === 'photo' && !talker.enabled()) console.warn('TALK_MODE=photo needs FAL_KEY. Until then the drawn Qorbobo talks.');
else console.log('Qorbobo talks: ' + (config.talkMode === 'photo' ? 'photo with lip sync (fal.ai)' : 'drawn in code, six looks, lips from the voice timing'));
/* without lip sync, the voice is still laid over the animated portrait */
const renderer = createRenderer({ dir: path.resolve(config.mediaDir, 'video'), concurrency: config.renderConcurrency || Math.max(1, os.cpus().length - 1), voiceUrl: config.voiceUrl, speak: talker.voiceEnabled() ? talker.speak : null });
const studio = createStudio({ db, tg, renderer });
const producer = createProducer({ db, tg, studio, config, talker });
const shop = createShop({ db, tg, config, fulfil: producer.fulfil });
buildBot({ bot, config, db, tg, studio, shop, producer });
const notifier = createNotifier({ db, tg, config });
const app = await buildApp({ db, config, notifier, shop, tg, producer });

/* Telegram calls this address; the path and the secret header both have to match. */
const hookSecret = config.webhookSecret || crypto.createHash('sha256').update('hook:' + config.botToken).digest('hex').slice(0, 40);
if (config.botMode === 'webhook') {
  app.post('/tg/' + hookSecret, { config: { rateLimit: false }, bodyLimit: 1024 * 1024 }, webhookCallback(bot, 'fastify', { secretToken: hookSecret }));
}

await app.listen({ port: config.port, host: config.host });
console.log('Sandiq is listening on ' + config.host + ':' + config.port);

/* ---------- background work ---------- */
if (config.workers) await notifier.recover();
const guard = (name, fn) => {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { console.error(name + ' failed:', e.message); }
    busy = false;
  };
};
/* With several copies of the server behind one address, let only one of them do this work (WORKERS=0 on the others). */
const timers = config.workers ? [
  setInterval(guard('send', () => notifier.runDue()), 1000),
  setInterval(guard('schedule', () => notifier.runSchedule()), 30_000),
  setInterval(guard('moderation', () => notifier.runModeration()), 5000),
  setInterval(guard('sweep', () => app.media.sweep(Date.now())), 10 * 60_000),
  setInterval(guard('video-sweep', () => app.media.sweepDir(path.resolve(config.mediaDir, 'video'), Date.now(), 3 * 86400e3)), 60 * 60_000),
  setInterval(guard('share-sweep', () => app.media.sweepDir(path.resolve(config.mediaDir, 'share'), Date.now(), 2 * 86400e3)), 6 * 60 * 60_000),
] : [];
/* samples are rendered once in the background, so the first tap on a video type does not wait */
if (config.workers && config.botMode !== 'off') setTimeout(() => producer.prewarm().catch((e) => console.error('prewarm failed:', e.message)), 5000);

/* ---------- Telegram setup: runs beside the server, so a slow Telegram never holds up the site ---------- */
async function setupTelegram() {
  await bot.init();
  await bot.api.setMyCommands([
    { command: 'start', description: 'Sandiq' },
    { command: 'help', description: 'Yordam' },
    { command: 'terms', description: 'Qoidalar' },
    { command: 'paysupport', description: "To'lov bo'yicha yordam" },
    { command: 'delete', description: "Ma'lumotlarimni o'chirish" },
  ]);
  if (config.webUrl) await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Sandiq', web_app: { url: config.webUrl + '/' } } });
  config.inlineMode = !!bot.botInfo.supports_inline_queries;
  if (!config.inlineMode) console.warn('Inline mode is off. In @BotFather send /setinline, pick the bot and type a placeholder, so share buttons send the real picture or video.');
  const updates = ['message', 'callback_query', 'inline_query', 'my_chat_member'];
  if (config.botMode === 'webhook' && config.webUrl) {
    await bot.api.setWebhook(config.webUrl + '/tg/' + hookSecret, { secret_token: hookSecret, allowed_updates: updates });
    console.log('Webhook set for @' + bot.botInfo.username);
  } else if (config.botMode === 'polling') {
    await bot.api.deleteWebhook();
    bot.start({ allowed_updates: updates });
    console.log('Polling as @' + bot.botInfo.username);
  }
  if (bot.botInfo.username !== config.botUsername) console.warn('BOT_USERNAME is ' + config.botUsername + ' but the token belongs to @' + bot.botInfo.username + '. Share links will point to the wrong bot.');
}
if (config.botMode !== 'off') setupTelegram().catch((e) => console.error('Telegram setup failed:', e.message));

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  timers.forEach(clearInterval);
  try { if (config.botMode === 'polling') await bot.stop(); } catch { /* not running */ }
  await app.close();
  await db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

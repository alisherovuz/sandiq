/* All settings come from the environment. See .env.example for every name. */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Chest = require('../../web/js/chest.js');
const Anim = require('../../web/js/anim.js');

export const REGIONS = ['toshkent_sh', 'samarqand', 'fargona', 'namangan', 'andijon', 'toshkent_v', 'qashqadaryo', 'buxoro', 'surxondaryo', 'xorazm', 'jizzax', 'qoraqalpogiston', 'navoiy', 'sirdaryo'];
export const SEALS = ['anor', 'zar', 'baxmal', 'archa', 'tun'];
export const LANGS = ['uz', 'ru', 'en'];
export const SKINS = Chest.SKINS;
export const DESIGNS = Object.entries(Anim.DESIGNS).filter(([, d]) => !d.hidden).map(([id, d]) => ({ id, price: d.price }));
export const VIDEOS = Anim.QORBOBO;
export const RELATIONS = ['ona', 'ota', 'dost', 'sevgili', 'ustoz', 'hamkasb'];
export const TONES = ['warm', 'respect', 'fun'];

/* Everything that costs money, in so'm. The prices live next to the drawings, in web/js. */
export const PRODUCTS = Object.fromEntries([
  ...SKINS.filter((s) => s.price).map((s) => ['skin:' + s.id, s.price]),
  ...DESIGNS.filter((d) => d.price).map((d) => ['design:' + d.id, d.price]),
  ...VIDEOS.filter((v) => v.price && !v.soon).map((v) => ['video:' + v.id, v.price]),
]);

export const LIMITS = {
  letterMax: 600,
  nameMax: 40,
  chestNameMax: 24,
  perChestPerSender: 3,
  perSenderPerHour: 30,
  perIpPerHour: 120,
  tabriksPerDay: 40,
  videosPerDay: 20,
  openOrders: 3,
};

export function loadConfig(env = process.env) {
  const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
  return {
    port: num(env.PORT, 8080),
    host: env.HOST || '0.0.0.0',
    botToken: env.BOT_TOKEN || '',
    botUsername: (env.BOT_USERNAME || 'sandiq_app').replace(/^@/, ''),
    botMode: env.BOT_MODE || 'webhook',
    webhookSecret: env.WEBHOOK_SECRET || '',
    webUrl: (env.WEB_URL || '').replace(/\/$/, ''),
    supportHandle: (env.SUPPORT_HANDLE || '').replace(/^@/, ''),
    adminIds: (env.ADMIN_IDS || '').split(',').map((s) => Number(s.trim())).filter(Boolean),
    adminChatId: Number(env.ADMIN_CHAT_ID || 0) || null,
    cardNumber: (env.CARD_NUMBER || '').replace(/\s+/g, ''),
    cardHolder: env.CARD_HOLDER || '',
    payLink: env.PAY_LINK || '',
    payWebhookSecret: env.PAY_WEBHOOK_SECRET || '',
    databaseUrl: env.DATABASE_URL || '',
    pgliteDir: env.PGLITE_DIR || './data/pglite',
    mediaDir: env.MEDIA_DIR || './data/media',
    webDir: env.WEB_DIR || '../web',
    unlockAt: Date.parse(env.UNLOCK_AT || '2027-01-01T00:00:00+05:00'),
    linkMode: env.LINK_MODE === 'start' ? 'start' : 'startapp',
    initDataMaxAge: num(env.INITDATA_MAX_AGE, 86400),
    paidBroadcast: env.PAID_BROADCAST === '1',
    sendPerSecond: num(env.SEND_PER_SECOND, 25),
    renderConcurrency: num(env.RENDER_CONCURRENCY, 0),
    moderationLlm: env.MODERATION_LLM === '1',
    writerLlm: env.WRITER_LLM === '1',
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    moderationModel: env.MODERATION_MODEL || 'claude-haiku-5-5',
    writerModel: env.WRITER_MODEL || 'claude-haiku-5-5',
    voiceUrl: env.VOICE_URL || '',
    elevenKey: env.ELEVENLABS_API_KEY || '',
    elevenVoice: env.ELEVENLABS_VOICE_ID || '',
    elevenModel: env.ELEVENLABS_MODEL || 'eleven_v3',
    falKey: env.FAL_KEY || '',
    falQueueUrl: (env.FAL_QUEUE_URL || 'https://queue.fal.run').replace(/\/$/, ''),
    talkMode: env.TALK_MODE === 'photo' ? 'photo' : 'drawn',
    talkModel: env.TALK_MODEL || 'veed/fabric-1.0',
    talkParams: (() => { try { return JSON.parse(env.TALK_PARAMS || '{"resolution":"720p"}'); } catch { return { resolution: '720p' }; } })(),
    talkFreeNewPerDay: num(env.TALK_FREE_NEW_PER_DAY, 200),
    talkImage: env.TALK_IMAGE || '',
    ipSalt: env.IP_SALT || 'sandiq',
    trustProxy: env.TRUST_PROXY !== '0',
    logRequests: env.LOG_REQUESTS === '1',
    regionsTtl: num(env.REGIONS_TTL_MS, 30000),
    workers: env.WORKERS !== '0',
    now: () => Date.now(),
  };
}

export const fmtSom = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";

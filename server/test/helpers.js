/* A complete server in memory: real Postgres (PGlite), a recorder instead of Telegram and a clock we can move. */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openDb, migrate } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { createNotifier } from '../src/notify.js';
import { createShop } from '../src/shop.js';
import { loadConfig } from '../src/config.js';
import { signInitData } from '../src/auth.js';

export const BOT_TOKEN = '123456:TEST_abcdefghijklmnopqrstuvwxyz012345';
export const START = Date.parse('2026-12-20T10:00:00+05:00');

/* By default each test file gets Postgres inside the process. Set TEST_DATABASE_URL to an admin address of a real
   Postgres server and every setup() makes its own fresh database there, so the production driver is exercised too. */
let made = 0;
async function freshDb() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return openDb({ memory: true });
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const name = 'sandiq_t_' + process.pid + '_' + (++made) + '_' + Date.now().toString(36);
  await admin.query('CREATE DATABASE ' + name);
  await admin.end();
  const target = new URL(url);
  target.pathname = '/' + name;
  return openDb({ databaseUrl: target.toString() });
}

export async function setup(overrides = {}) {
  const clock = { t: START };
  const mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sandiq-media-'));
  const webDir = fileURLToPath(new URL('../../web', import.meta.url));
  const config = Object.assign(
    loadConfig({ BOT_TOKEN, WEB_URL: 'https://sandiq.test', MEDIA_DIR: mediaDir, WEB_DIR: webDir, CARD_NUMBER: '8600123456789012', CARD_HOLDER: 'N. Alisherov', ADMIN_CHAT_ID: '-100500', ADMIN_IDS: '900', PAY_WEBHOOK_SECRET: 'whsec' }),
    { now: () => clock.t, regionsTtl: 0 },
    overrides
  );
  const db = await freshDb();
  await migrate(db);
  const sent = [];
  const tg = {
    fail: null,
    async sendMessage(chatId, text, extra) { const e = tg.fail && tg.fail(chatId); if (e) throw e; sent.push({ chatId, text, extra }); },
    async sendPhoto(chatId, photo, extra) { const e = tg.fail && tg.fail(chatId); if (e) throw e; sent.push({ chatId, photo, extra }); return { message_id: sent.length }; },
    async sendDocument(chatId, doc, extra) { sent.push({ chatId, doc, extra }); return { message_id: sent.length }; },
    async sendVideo(chatId, video, extra) { sent.push({ chatId, video, extra }); return { message_id: sent.length, video: { file_id: 'v' + sent.length } }; },
    async deleteMessage() {},
  };
  const fulfilled = [];
  const shop = createShop({ db, tg, config, fulfil: async (u, order) => { fulfilled.push({ user: u.id, item: order.item, detail: order.detail, payload: order.payload }); }, log: { error() {} } });
  const notifier = createNotifier({ db, tg, config, log: { error() {} } });
  const app = await buildApp({ db, config, notifier, shop });
  const tma = (id, extra = {}, ageSec = 0) => 'tma ' + signInitData(
    { auth_date: String(Math.floor(clock.t / 1000) - ageSec), user: Object.assign({ id, first_name: 'U' + id, language_code: 'uz', allows_write_to_pm: true }, extra) },
    BOT_TOKEN
  );
  const call = async (method, url, { as, body } = {}) => {
    const res = await app.inject({ method, url, headers: as ? { authorization: as } : {}, payload: body });
    let json = null;
    try { json = res.json(); } catch { json = null; }
    return { status: res.statusCode, json, res };
  };
  /* open a chest for a Telegram user and return its slug */
  const chest = async (id, name = 'User' + id, region = 'samarqand', ref) => (await call('POST', '/api/me', { as: tma(id), body: { name, region, lang: 'uz', ref } })).json.me.slug;
  const letter = (slug, as, body = 'Yozda Chorvoqqa borganimizni eslaysanmi?', fromName = 'Madina') =>
    call('POST', '/api/chest/' + slug + '/letters', { as, body: { prompt: '2027-yilda senga tilagim', body, fromName, seal: 'zar' } });
  const close = async () => { await app.close(); await db.close(); };
  return { app, db, config, clock, tg, sent, notifier, shop, fulfilled, tma, call, chest, letter, close, mediaDir };
}

/* The smallest byte string our checker accepts as a JPEG of the given size. */
export function fakeJpeg(width, height, pad = 400) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.alloc(pad, 0x11), Buffer.from([0xff, 0xd9])]);
}
export const dataUrl = (buf, type = 'image/jpeg') => 'data:' + type + ';base64,' + buf.toString('base64');

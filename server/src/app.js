/* The HTTP side: the API the mini app talks to, plus the mini app's own files. */
import path from 'node:path';
import fs from 'node:fs/promises';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { REGIONS, SEALS, LANGS, LIMITS, SKINS } from './config.js';
import { checkInitData, sha256, newToken, randomId } from './auth.js';
import { cleanText, cleanName, moderate } from './moderation.js';
import { loadUser, pubMe, hideLetter, skinAllowed, openChest, deleteUser } from './core.js';
import { decodeJpeg, createMedia } from './media.js';
import { pickLang } from './texts.js';
import { shareCardJpeg } from './images.js';

class ApiError extends Error {
  constructor(status, code, extra) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra || null;
  }
}
const bad = (status, code, extra) => new ApiError(status, code, extra);

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

export async function buildApp({ db, config, notifier, shop, tg = null, producer = null }) {
  const app = Fastify({ logger: config.logRequests, trustProxy: config.trustProxy, bodyLimit: 32 * 1024 });
  const media = createMedia({ dir: path.resolve(config.mediaDir), baseUrl: config.webUrl });
  app.decorate('media', media);

  /* ---------- who is calling ---------- */
  app.decorateRequest('auth', null);
  app.decorateRequest('authBad', false);
  app.addHook('onRequest', async (req) => {
    const h = req.headers.authorization || '';
    if (h.startsWith('tma ')) {
      const d = checkInitData(h.slice(4), config.botToken, config.initDataMaxAge, config.now());
      if (d) req.auth = { kind: 'tg', tgId: d.user.id, tgUser: d.user };
      else req.authBad = true; /* a Telegram session we cannot verify must never quietly become a new visitor */
    } else if (h.startsWith('web ')) {
      const tok = h.slice(4).trim();
      if (/^[A-Za-z0-9_-]{20,64}$/.test(tok)) req.auth = { kind: 'web', tokenHash: sha256(tok) };
    }
  });

  /* Many phones in one city share one address, so signed-in Telegram users are counted per person, not per address. */
  await app.register(rateLimit, {
    global: true,
    timeWindow: 60_000,
    max: (req, key) => (String(key).startsWith('tg:') ? 180 : 900),
    keyGenerator: (req) => (req.auth && req.auth.kind === 'tg' ? 'tg:' + req.auth.tgId : 'ip:' + req.ip),
    allowList: (req) => !req.url.startsWith('/api/'),
  });

  app.addHook('preHandler', async (req) => {
    if (req.authBad && req.url.startsWith('/api/')) throw bad(401, 'bad_auth');
  });

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) return reply.code(err.status).send(Object.assign({ code: err.code }, err.extra || {}));
    const sc = err.statusCode || 0;
    if (sc === 429) return reply.code(429).send({ code: 'rate' });
    if (sc === 413) return reply.code(413).send({ code: 'too_big' });
    if (err.validation) return reply.code(400).send({ code: 'bad_request' });
    if (sc >= 400 && sc < 500) return reply.code(sc).send({ code: sc === 404 ? 'not_found' : sc === 403 ? 'forbidden' : 'bad_request' });
    req.log.error(err);
    if (!config.logRequests) console.error('api error', req.method, req.url, err && err.message);
    return reply.code(500).send({ code: 'error' });
  });

  app.setNotFoundHandler((req, reply) => reply.code(404).send({ code: 'not_found' }));

  async function who(req, { create = false } = {}) {
    if (!req.auth) return null;
    if (req.auth.kind === 'web') return loadUser(db, 'web', req.auth.tokenHash);
    const tu = req.auth.tgUser;
    let u = await loadUser(db, 'tg', tu.id);
    if (!u && create) {
      await db.query('INSERT INTO users (tg_id, lang, can_write) VALUES ($1, $2, $3) ON CONFLICT (tg_id) DO NOTHING', [tu.id, pickLang(tu.language_code), !!tu.allows_write_to_pm]);
      u = await loadUser(db, 'tg', tu.id);
    } else if (u && !u.can_write && tu.allows_write_to_pm) {
      await db.query('UPDATE users SET can_write = TRUE WHERE id = $1', [u.id]);
      u.can_write = true;
    }
    return u;
  }
  function need(u) {
    if (!u || !u.slug) throw bad(401, 'no_me');
    return u;
  }
  const tgCode = (e) => e && (e.error_code || (e.payload && e.payload.error_code));

  /* small per-day counters kept in memory; a restart resets them, which is fine for soft limits */
  const counters = new Map();
  function bump(key, max) {
    const day = Math.floor(config.now() / 86400e3);
    const k = day + ':' + key;
    if (counters.size > 200000) counters.clear();
    const n = (counters.get(k) || 0) + 1;
    counters.set(k, n);
    return n <= max;
  }

  /* ---------- start ---------- */
  app.get('/api/init', async (req) => {
    const u = await who(req, { create: true });
    const out = { now: config.now(), unlockAt: config.unlockAt, me: pubMe(u), chest: null, tabrik: null };
    const c = String(req.query.c || '').toLowerCase();
    if (/^[a-z0-9]{4,24}$/.test(c)) {
      const o = (await db.query('SELECT id, slug, name, region, skin, letters_count FROM users WHERE slug = $1', [c])).rows[0];
      if (o) out.chest = { slug: o.slug, name: o.name, region: o.region, skin: o.skin, count: o.letters_count, mine: !!u && u.id === o.id };
    }
    const t = String(req.query.t || '');
    if (/^[a-z0-9]{6,24}$/.test(t)) {
      const r = (await db.query('UPDATE tabriks SET opens = opens + 1 WHERE id = $1 RETURNING to_name, from_name, greeting, body, design', [t])).rows[0];
      if (r) out.tabrik = { to: r.to_name, from: r.from_name, greeting: r.greeting, text: r.body, design: r.design };
    }
    return out;
  });

  /* ---------- my chest: create or change ---------- */
  app.post('/api/me', { config: { rateLimit: { timeWindow: 3600_000, max: (req, key) => (String(key).startsWith('tg:') ? 60 : 120) } } }, async (req) => {
    const b = req.body || {};
    const name = b.name === undefined ? undefined : cleanName(b.name, LIMITS.chestNameMax);
    if (name !== undefined && name.length < 2) throw bad(422, 'no_name');
    if (name !== undefined && moderate(name, { minLength: 0 }) !== 'ok') throw bad(422, 'blocked');
    if (b.region !== undefined && !REGIONS.includes(b.region)) throw bad(422, 'bad_region');
    if (b.lang !== undefined && !LANGS.includes(b.lang)) throw bad(422, 'bad_lang');
    if (b.skin !== undefined && !SKINS.some((x) => x.id === b.skin)) throw bad(422, 'bad_skin');

    let u = await who(req, { create: true });
    let token;
    if (!u) {
      if (req.auth) throw bad(401, 'bad_token');
      if (!name) throw bad(422, 'no_name');
      token = newToken();
      const ins = await db.query('INSERT INTO users (web_token_hash, lang) VALUES ($1, $2) RETURNING id', [sha256(token), b.lang || 'uz']);
      u = await loadUser(db, 'id', ins.rows[0].id);
    }
    if (b.skin !== undefined && !skinAllowed(u, b.skin)) throw bad(402, 'locked_skin');

    if (!u.slug) {
      if (!name) throw bad(422, 'no_name');
      await openChest(db, u.id, { name, region: b.region || null, lang: b.lang, randomId, now: config.now() });
      const ref = String(b.ref || '').toLowerCase();
      if (/^[a-z0-9]{4,24}$/.test(ref)) {
        const inviter = (await db.query('SELECT id FROM users WHERE slug = $1', [ref])).rows[0];
        if (inviter && inviter.id !== u.id) await db.query('UPDATE users SET ref_user_id = $2 WHERE id = $1 AND ref_user_id IS NULL', [u.id, inviter.id]);
      }
      if (b.skin) await db.query('UPDATE users SET skin = $2 WHERE id = $1', [u.id, b.skin]);
    } else {
      await db.tx(async (q) => {
        if (b.region && b.region !== u.region && u.letters_count > 0) {
          if (u.region) await q.query('UPDATE region_counts SET letters = GREATEST(letters - $2, 0) WHERE region = $1', [u.region, u.letters_count]);
          await q.query('INSERT INTO region_counts (region, letters) VALUES ($1, $2) ON CONFLICT (region) DO UPDATE SET letters = region_counts.letters + EXCLUDED.letters', [b.region, u.letters_count]);
        }
        await q.query('UPDATE users SET name = COALESCE($2, name), region = COALESCE($3, region), lang = COALESCE($4, lang), skin = COALESCE($5, skin) WHERE id = $1',
          [u.id, name || null, b.region || null, b.lang || null, b.skin || null]);
      });
    }
    const me = pubMe(await loadUser(db, 'id', u.id));
    return token ? { me, token } : { me };
  });

  app.delete('/api/me', async (req) => {
    const u = await who(req);
    if (!u) throw bad(401, 'no_me');
    await deleteUser(db, u);
    return { ok: true };
  });

  /* ---------- a friend's chest ---------- */
  app.get('/api/chest/:slug', async (req) => {
    const slug = String(req.params.slug || '').toLowerCase();
    const o = (await db.query('SELECT id, slug, name, region, skin, letters_count FROM users WHERE slug = $1', [slug])).rows[0];
    if (!o) throw bad(404, 'not_found');
    const u = await who(req);
    return { chest: { slug: o.slug, name: o.name, region: o.region, skin: o.skin, count: o.letters_count, mine: !!u && u.id === o.id } };
  });

  app.post('/api/chest/:slug/letters', async (req) => {
    if (config.now() >= config.unlockAt) throw bad(409, 'closed');
    const slug = String(req.params.slug || '').toLowerCase();
    const owner = (await db.query('SELECT id, tg_id, region FROM users WHERE slug = $1', [slug])).rows[0];
    if (!owner) throw bad(404, 'not_found');

    const b = req.body || {};
    const body = cleanText(b.body, LIMITS.letterMax);
    const verdict = moderate(body);
    if (verdict !== 'ok') throw bad(422, verdict);
    const fromName = cleanName(b.fromName, LIMITS.nameMax);
    if (!fromName) throw bad(422, 'no_name');
    if (moderate(fromName, { minLength: 0 }) !== 'ok') throw bad(422, 'blocked');
    const prompt = cleanName(b.prompt, 120);
    const seal = SEALS.includes(b.seal) ? b.seal : SEALS[0];

    const sender = await who(req, { create: true });
    if (sender && sender.id === owner.id) throw bad(409, 'own');
    const ipHash = sha256(config.ipSalt + ':' + req.ip).slice(0, 32);
    const hourAgo = new Date(config.now() - 3600e3);
    if (sender) {
      const c = (await db.query(
        'SELECT count(*) FILTER (WHERE chest_user_id = $2)::int AS same, count(*) FILTER (WHERE created_at > $3)::int AS recent FROM letters WHERE from_user_id = $1',
        [sender.id, owner.id, hourAgo])).rows[0];
      if (c.same >= LIMITS.perChestPerSender || c.recent >= LIMITS.perSenderPerHour) throw bad(429, 'limit');
    } else {
      const c = (await db.query(
        'SELECT count(*) FILTER (WHERE chest_user_id = $2)::int AS same, count(*)::int AS recent FROM letters WHERE ip_hash = $1 AND created_at > $3',
        [ipHash, owner.id, hourAgo])).rows[0];
      if (c.same >= LIMITS.perChestPerSender * 4 || c.recent >= LIMITS.perIpPerHour) throw bad(429, 'limit');
    }

    const count = await db.tx(async (q) => {
      await q.query(
        'INSERT INTO letters (public_id, chest_user_id, from_user_id, from_name, prompt, body, seal, ip_hash, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [randomId(12), owner.id, sender ? sender.id : null, fromName, prompt, body, seal, ipHash, new Date(config.now())]);
      const up = await q.query(
        'UPDATE users SET letters_count = letters_count + 1, pending_letters = pending_letters + CASE WHEN letters_count = 0 THEN 0 ELSE 1 END WHERE id = $1 RETURNING letters_count',
        [owner.id]);
      if (owner.region) await q.query('INSERT INTO region_counts (region, letters) VALUES ($1, 1) ON CONFLICT (region) DO UPDATE SET letters = region_counts.letters + 1', [owner.region]);
      const n = up.rows[0].letters_count;
      if (n === 1 && owner.tg_id) await notifier.enqueue(q, owner.id, 'first_letter', { dedupe: 'once' });
      if (sender && sender.tg_id && !sender.slug) await notifier.enqueue(q, sender.id, 'own_reminder', { dedupe: 'once', runAt: config.now() + 10 * 60e3 });
      return n;
    });
    return { ok: true, count };
  });

  /* ---------- my letters, after the opening ---------- */
  app.get('/api/letters', async (req) => {
    const u = need(await who(req));
    if (config.now() < config.unlockAt) throw bad(403, 'locked', { unlockAt: config.unlockAt });
    const r = await db.query('SELECT public_id, prompt, body, from_name, seal, thanked, created_at FROM letters WHERE chest_user_id = $1 AND NOT hidden ORDER BY id LIMIT 2000', [u.id]);
    return { letters: r.rows.map((l) => ({ id: l.public_id, prompt: l.prompt, body: l.body, fromName: l.from_name, seal: l.seal, thanked: l.thanked, at: new Date(l.created_at).getTime() })) };
  });

  app.post('/api/letters/:id/thank', async (req) => {
    const u = need(await who(req));
    if (config.now() < config.unlockAt) throw bad(403, 'locked');
    const l = (await db.query('UPDATE letters SET thanked = TRUE WHERE public_id = $1 AND chest_user_id = $2 AND NOT thanked AND NOT hidden RETURNING id, from_user_id', [String(req.params.id), u.id])).rows[0];
    if (l && l.from_user_id) await notifier.enqueue(db, l.from_user_id, 'thanks', { payload: { name: u.name }, dedupe: 'l' + l.id });
    return { ok: true };
  });

  app.post('/api/letters/:id/hide', async (req) => {
    const u = need(await who(req));
    if (config.now() < config.unlockAt) throw bad(403, 'locked');
    const l = (await db.query('SELECT id FROM letters WHERE public_id = $1 AND chest_user_id = $2', [String(req.params.id), u.id])).rows[0];
    if (!l) throw bad(404, 'not_found');
    const out = await hideLetter(db, l.id);
    if (out) return out;
    return { count: (await db.query('SELECT letters_count FROM users WHERE id = $1', [u.id])).rows[0].letters_count };
  });

  /* ---------- regions table ---------- */
  let regions = { at: 0, data: null };
  app.get('/api/regions', async () => {
    const ttl = config.regionsTtl ?? 30000;
    if (!regions.data || Date.now() - regions.at >= ttl) {
      const r = await db.query('SELECT region, letters FROM region_counts');
      const map = Object.fromEntries(r.rows.map((x) => [x.region, Number(x.letters)]));
      regions = { at: Date.now(), data: { sample: false, rows: REGIONS.map((id) => ({ id, count: map[id] || 0 })).sort((a, b) => b.count - a.count) } };
    }
    return regions.data;
  });

  const BIG = { bodyLimit: Math.round(2.2 * 1024 * 1024) };
  app.post('/api/cards', BIG, async (req) => {
    const u = need(await who(req));
    const buf = decodeJpeg((req.body || {}).image, { maxBytes: 1.5 * 1024 * 1024, width: 1080, height: 1920 });
    if (!buf) throw bad(422, 'bad_image');
    if (!bump('card:' + u.id, 40)) throw bad(429, 'limit');
    return { url: await media.saveStory(buf) };
  });

  /* ---------- sharing my chest: Telegram sends a picture with a button, not a bare link ---------- */
  app.post('/api/share', async (req) => {
    const u = need(await who(req));
    if (!u.slug) throw bad(409, 'no_chest');
    if (!u.tg_id || !tg || !producer || !config.webUrl) throw bad(409, 'no_share');
    if (!bump('share:' + u.id, 60)) throw bad(429, 'limit');
    const r = await tg.savePrepared(u.tg_id, producer.chestResult(u), { allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true });
    return { id: r.id };
  });

  /* The share picture. Its address carries the count, skin and language, so a changed chest gets a new picture. */
  const shareDir = path.join(media.dir, 'share');
  app.get('/share/c/:file', async (req, reply) => {
    const m = /^([a-z0-9]{4,24})\.jpg$/.exec(req.params.file);
    if (!m) return reply.code(404).send({ code: 'not_found' });
    const o = (await db.query('SELECT slug, name, skin, lang, letters_count FROM users WHERE slug = $1', [m[1]])).rows[0];
    if (!o) return reply.code(404).send({ code: 'not_found' });
    const file = path.join(shareDir, [o.slug, o.skin, Math.min(o.letters_count, 999), o.lang].join('-') + '.jpg');
    let buf;
    try { buf = await fs.readFile(file); } catch {
      buf = await shareCardJpeg({ name: o.name, skin: o.skin, count: o.letters_count, lang: o.lang });
      await fs.mkdir(shareDir, { recursive: true });
      await fs.writeFile(file, buf);
    }
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'public, max-age=300').send(buf);
  });

  /* ---------- payment service webhook (Rahmat or another provider) ---------- */
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
      req.rawBody = body;
      try { done(null, JSON.parse(body)); } catch (e) { e.statusCode = 400; done(e); }
    });
    scope.post('/pay/webhook', { config: { rateLimit: false } }, async (req, reply) => {
      if (!shop || !shop.checkSignature(req.rawBody || '', req.headers['x-signature'])) return reply.code(401).send({ code: 'bad_signature' });
      const r = await shop.webhook(req.body || {});
      return reply.code(r.ok ? 200 : 422).send(r);
    });
  });

  app.get('/healthz', async () => {
    await db.query('SELECT 1');
    return { ok: true };
  });

  /* ---------- the mini app's own files ---------- */
  const webDir = path.resolve(config.webDir);
  const clientConfig = {
    apiBase: '/', webBase: config.webUrl, botUsername: config.botUsername, demo: false,
    linkMode: config.linkMode, unlockAt: new Date(config.unlockAt).toISOString(),
  };
  /* Region pictures: drop files named like samarqand.webp into web/img/regions and the scene uses them. */
  try {
    for (const file of await fs.readdir(path.join(webDir, 'img', 'regions'))) {
      const m = /^([a-z_]+)\.(webp|jpg|jpeg|png)$/.exec(file);
      if (m && REGIONS.includes(m[1])) (clientConfig.regionArt ||= {})[m[1]] = 'img/regions/' + file;
    }
  } catch { /* no pictures yet: the drawn skylines are used */ }

  let html = null;
  async function page(req, reply) {
    if (html === null) {
      const raw = await fs.readFile(path.join(webDir, 'index.html'), 'utf8');
      html = raw
        .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">')
        .replace('<!--SANDIQ_CONFIG-->', '<script src="https://telegram.org/js/telegram-web-app.js"></script>\n<script src="/config.js"></script>');
    }
    return reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-cache').header('content-security-policy', CSP).send(html);
  }
  app.get('/', page);
  app.get('/index.html', page);
  app.get('/c/:slug', page);
  app.get('/t/:id', page);
  app.get('/config.js', (req, reply) => reply.header('content-type', 'text/javascript; charset=utf-8').header('cache-control', 'no-cache').send('window.SANDIQ_CONFIG=' + JSON.stringify(clientConfig) + ';'));

  await fs.mkdir(media.dir, { recursive: true });
  await app.register(fastifyStatic, { root: media.dir, prefix: '/media/', index: false, maxAge: '2h', decorateReply: false });
  await app.register(fastifyStatic, { root: webDir, prefix: '/', index: false, maxAge: '1h' });

  return app;
}

/* The Telegram bot is the front door: a banner with your own chest and a few big buttons, like a menu.
   Questions (for whom, which name, which tone, which design) are asked here, in the chat. */
import { Bot, InputFile } from 'grammy';
import { RELATIONS, TONES, DESIGNS, PRODUCTS, LIMITS, VIDEOS, fmtSom } from './config.js';
import { say, pickLang, ADMIN, letterText } from './texts.js';
import { loadUser, owns, openChest, deleteUser } from './core.js';
import { cleanName, cleanText, moderate } from './moderation.js';
import { randomId } from './auth.js';
import { bannerJpeg, bannerKey, designGridJpeg, daysLeft, lookGridJpeg } from './images.js';
import { LOOKS } from './produce.js';
import { writeLetter } from './writer.js';

/* The few Telegram calls the rest of the server needs, so tests can swap them for a recorder. */
export function tgFacade(bot) {
  const file = (x) => (typeof x === 'string' ? x : x.path ? new InputFile(x.path) : new InputFile(x.buffer, 'sandiq.jpg'));
  return {
    sendMessage: (chatId, text, extra) => bot.api.sendMessage(chatId, text, extra),
    sendPhoto: (chatId, photo, extra) => bot.api.sendPhoto(chatId, file(photo), extra),
    sendVideo: (chatId, video, extra) => bot.api.sendVideo(chatId, file(video), extra),
    sendDocument: (chatId, doc, extra) => bot.api.sendDocument(chatId, file(doc), extra),
    savePrepared: (userId, result, extra) => bot.api.savePreparedInlineMessage(userId, result, extra),
    deleteMessage: (chatId, id) => bot.api.deleteMessage(chatId, id).catch(() => {}),
  };
}

const LANG_BUTTONS = (prefix) => [[{ text: "🇺🇿 O'zbekcha", callback_data: prefix + 'uz' }, { text: '🇷🇺 Русский', callback_data: prefix + 'ru' }, { text: '🇬🇧 English', callback_data: prefix + 'en' }]];
const pairs = (list) => list.reduce((rows, b, i) => (i % 2 ? rows[rows.length - 1].push(b) : rows.push([b]), rows), []);

export function buildBot({ bot, config, db, tg, studio, shop, producer }) {
  bot = bot || new Bot(config.botToken);
  const isAdmin = (id) => config.adminIds.includes(id);
  const counters = new Map();
  function allow(key, max) {
    const k = Math.floor(config.now() / 86400e3) + ':' + key;
    if (counters.size > 200000) counters.clear();
    const n = (counters.get(k) || 0) + 1;
    counters.set(k, n);
    return n <= max;
  }

  async function me(ctx) {
    const lang = pickLang(ctx.from.language_code);
    await db.query('INSERT INTO users (tg_id, lang, can_write) VALUES ($1, $2, TRUE) ON CONFLICT (tg_id) DO UPDATE SET can_write = TRUE', [ctx.from.id, lang]);
    return loadUser(db, 'tg', ctx.from.id);
  }
  async function setFlow(u, patch, replace) {
    const next = replace ? patch : Object.assign({}, u.flow || {}, patch);
    await db.query('UPDATE users SET flow = $2::text::jsonb WHERE id = $1', [u.id, JSON.stringify(next)]);
    u.flow = next;
  }
  const isOpen = () => config.now() >= config.unlockAt;

  /* ---------- the menu ---------- */
  async function menu(ctx, u) {
    const lang = u.lang;
    const open = isOpen();
    const rows = [];
    rows.push([{ text: say(lang, 'btn.qorbobo'), callback_data: 'm:qb', style: 'danger' }]);
    rows.push([{ text: say(lang, 'btn.tabrik'), callback_data: 'm:tb', style: 'success' }]);
    if (config.webUrl) rows.push([{ text: say(lang, open ? 'btn.read' : 'btn.chest'), web_app: { url: config.webUrl + '/' }, style: 'primary' }]);
    rows.push([{ text: say(lang, 'btn.recap'), callback_data: 'm:recap' }, { text: say(lang, 'btn.lang'), callback_data: 'm:lang' }]);
    const p = { skin: u.skin, count: u.letters_count, open, days: daysLeft(config.now(), config.unlockAt), lang };
    const caption = say(lang, open ? 'menu.opened' : 'menu', { name: u.name || ctx.from.first_name || '', count: u.letters_count });
    return studio.photo(ctx.chat.id, bannerKey(p), () => bannerJpeg(p), { caption, reply_markup: { inline_keyboard: rows } });
  }

  /* ---------- first visit: language, then name ---------- */
  async function onboard(ctx, u) {
    const f = u.flow || {};
    if (!f.langSet) return ctx.reply(say(u.lang, 'lang.ask'), { reply_markup: { inline_keyboard: LANG_BUTTONS('o:l:') } });
    await setFlow(u, { step: 'name' });
    const name = cleanName(ctx.from.first_name, 24);
    if (name.length >= 2 && moderate(name, { minLength: 0 }) === 'ok') {
      return ctx.reply(say(u.lang, 'name.ask', { name }), { reply_markup: { inline_keyboard: [[{ text: say(u.lang, 'name.ok'), callback_data: 'o:n', style: 'success' }]] } });
    }
    return ctx.reply(say(u.lang, 'name.askEmpty'));
  }
  async function finishOnboarding(ctx, u, name) {
    await openChest(db, u.id, { name, region: null, lang: u.lang, randomId, now: config.now() });
    if (u.flow.ref) {
      const inviter = (await db.query('SELECT id FROM users WHERE slug = $1', [u.flow.ref])).rows[0];
      if (inviter && inviter.id !== u.id) await db.query('UPDATE users SET ref_user_id = $2 WHERE id = $1 AND ref_user_id IS NULL', [u.id, inviter.id]);
    }
    await setFlow(u, { langSet: true }, true);
    return menu(ctx, await loadUser(db, 'id', u.id));
  }
  async function home(ctx, u) {
    if (!u.slug) return onboard(ctx, u);
    return menu(ctx, u);
  }

  /* ---------- /start ---------- */
  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    const u = await me(ctx);
    const arg = String(ctx.match || '').trim();
    if (/^c_[A-Za-z0-9]{4,24}$/.test(arg)) {
      const slug = arg.slice(2).toLowerCase();
      const owner = (await db.query('SELECT name FROM users WHERE slug = $1', [slug])).rows[0];
      if (!u.slug) await setFlow(u, { ref: slug });
      if (owner && config.webUrl) return ctx.reply(say(u.lang, 'invite', { name: owner.name }), { reply_markup: { inline_keyboard: [[{ text: say(u.lang, 'invite.btn'), web_app: { url: config.webUrl + '/?c=' + slug }, style: 'primary' }]] } });
      await ctx.reply(say(u.lang, 'invite.gone'));
      return home(ctx, u);
    }
    if (/^t_[a-z0-9]{6,24}$/.test(arg) && config.webUrl) {
      return ctx.reply(say(u.lang, 'card'), { reply_markup: { inline_keyboard: [[{ text: say(u.lang, 'card.btn'), web_app: { url: config.webUrl + '/?t=' + arg.slice(2) }, style: 'primary' }]] } });
    }
    if (/^buy_skin_[a-z]+$/.test(arg) && u.slug) return buy(ctx, u, 'skin:' + arg.slice(9));
    if (arg === 'qb') { await setFlow(u, { step: '' }); return producer.pick(u); }
    return home(ctx, u);
  });

  const plain = (key) => async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    const u = await me(ctx);
    return ctx.reply(say(u.lang, key, { handle: config.supportHandle }));
  };
  bot.command('help', plain('help'));
  bot.command('terms', plain('terms'));
  bot.command('paysupport', plain('paysupport'));
  bot.command('delete', async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    const u = await me(ctx);
    return ctx.reply(say(u.lang, 'delete.ask'), { reply_markup: { inline_keyboard: [[{ text: say(u.lang, 'delete.yes'), callback_data: 'del:yes', style: 'danger' }, { text: say(u.lang, 'btn.cancel'), callback_data: 'm:menu' }]] } });
  });

  /* ---------- buying ---------- */
  async function buy(ctx, u, item, detail = '', payload = {}) {
    if (!PRODUCTS[item]) return;
    const r = await shop.create(u, item, detail, payload);
    if (r.tooMany) return ctx.reply(say(u.lang, 'pay.tooMany'));
    const o = shop.offer(u.lang, r.order);
    return ctx.reply(o.text, o.extra);
  }

  /* ---------- tabrik questions ---------- */
  async function askTone(ctx, u) {
    await setFlow(u, { step: '' });
    const tones = say(u.lang, 'tb.tones');
    return ctx.reply(say(u.lang, 'tb.tone'), { reply_markup: { inline_keyboard: [TONES.map((t) => ({ text: tones[t], callback_data: 'tb:t:' + t }))] } });
  }
  const textButtons = (lang) => ({ inline_keyboard: [[{ text: say(lang, 'tb.textOk'), callback_data: 'tb:x:ok', style: 'success' }], [{ text: say(lang, 'tb.textNew'), callback_data: 'tb:x:new' }, { text: say(lang, 'tb.textOwn'), callback_data: 'tb:x:own' }]] });
  async function askDesign(ctx, u) {
    await setFlow(u, { step: '' });
    const names = say(u.lang, 'tb.designs');
    const prices = Object.fromEntries(DESIGNS.map((d) => [d.id, d.price ? fmtSom(d.price) : '']));
    const buttons = DESIGNS.map((d, i) => ({ text: `${i + 1}. ${names[d.id]}${d.price && !owns(u, 'design:' + d.id) ? ' · ' + fmtSom(d.price) : ''}`, callback_data: 'tb:d:' + d.id }));
    return studio.photo(ctx.chat.id, 'grid:' + u.lang, () => designGridJpeg(u.lang, names, prices), { caption: say(u.lang, 'tb.design'), reply_markup: { inline_keyboard: pairs(buttons) } });
  }

  /* ---------- buttons ---------- */
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (data.startsWith('adm:')) return adminDecision(ctx, data);
    const u = await me(ctx);
    const lang = u.lang;
    const [scope, a, b] = data.split(':');
    const done = (text, alert) => ctx.answerCallbackQuery(text ? { text, show_alert: !!alert } : undefined).catch(() => {});
    try {
      if (scope === 'o') {
        if (a === 'l' && ['uz', 'ru', 'en'].includes(b)) { await db.query('UPDATE users SET lang = $2 WHERE id = $1', [u.id, b]); u.lang = b; await setFlow(u, { langSet: true }); }
        if (a === 'n' && !u.slug) { await done(); return finishOnboarding(ctx, u, cleanName(ctx.from.first_name, 24)); }
        await done();
        return onboard(ctx, u);
      }
      if (scope === 'm') {
        if (a === 'recap') return done(say(lang, 'recap.soon'), true);
        await done();
        if (a === 'qb') { await setFlow(u, { step: '' }); return producer.pick(u); }
        if (!u.slug) return onboard(ctx, u);
        if (a === 'menu') { await setFlow(u, { step: '' }); return menu(ctx, u); }
        if (a === 'lang') return ctx.reply(say(lang, 'lang.ask'), { reply_markup: { inline_keyboard: LANG_BUTTONS('L:') } });
        if (a === 'tb') {
          await setFlow(u, { step: '', tb: {} });
          const rel = say(lang, 'tb.rel');
          return ctx.reply(say(lang, 'tb.who'), { reply_markup: { inline_keyboard: pairs(RELATIONS.map((r) => ({ text: rel[r], callback_data: 'tb:r:' + r }))) } });
        }
      }
      if (scope === 'L' && ['uz', 'ru', 'en'].includes(a)) {
        await db.query('UPDATE users SET lang = $2 WHERE id = $1', [u.id, a]);
        u.lang = a;
        await done();
        return menu(ctx, u);
      }
      if (scope === 'tb') {
        const tb = Object.assign({}, (u.flow && u.flow.tb) || {});
        if (a === 'r' && RELATIONS.includes(b)) {
          tb.rel = b;
          await setFlow(u, { tb, step: 'tb_name' });
          await done();
          return ctx.reply(say(lang, 'tb.name'), { reply_markup: { inline_keyboard: [[{ text: say(lang, 'tb.noName'), callback_data: 'tb:n:-' }]] } });
        }
        if (!tb.rel) { await done(); return menu(ctx, u); }
        if (a === 'n') { tb.to = ''; await setFlow(u, { tb }); await done(); return askTone(ctx, u); }
        if (a === 't' && TONES.includes(b)) {
          tb.tone = b; tb.n = 0;
          tb.text = await writeLetter({ lang, rel: tb.rel, tone: b, n: 0, config, fetchImpl: config.fetchImpl });
          await setFlow(u, { tb });
          await done();
          return ctx.reply(say(lang, 'tb.text', { text: tb.text }), { reply_markup: textButtons(lang) });
        }
        if (a === 'x' && tb.tone) {
          if (b === 'new') {
            tb.n = (tb.n || 0) + 1;
            tb.text = await writeLetter({ lang, rel: tb.rel, tone: tb.tone, n: tb.n, config, fetchImpl: config.fetchImpl });
            await setFlow(u, { tb });
            await done();
            return ctx.editMessageText(say(lang, 'tb.text', { text: tb.text }), { reply_markup: textButtons(lang) }).catch(() => ctx.reply(say(lang, 'tb.text', { text: tb.text }), { reply_markup: textButtons(lang) }));
          }
          if (b === 'own') { await setFlow(u, { step: 'tb_text' }); await done(); return ctx.reply(say(lang, 'tb.ownAsk')); }
          if (b === 'ok') { await done(); return askDesign(ctx, u); }
        }
        if (a === 'd' && DESIGNS.some((d) => d.id === b) && tb.text) {
          await done();
          tb.design = b;
          const spec = { rel: tb.rel, to: tb.to || '', tone: tb.tone, text: tb.text, design: b };
          await setFlow(u, { tb: {}, step: '' });
          const d = DESIGNS.find((x) => x.id === b);
          if (d.price && !owns(u, 'design:' + b)) return buy(ctx, u, 'design:' + b, '', { tabrik: spec });
          if (!allow('tb:' + u.id, LIMITS.tabriksPerDay)) return ctx.reply(say(lang, 'limit'));
          if (studio.busy()) return ctx.reply(say(lang, 'busy'));
          return producer.tabrik(u, spec);
        }
        return done();
      }
      if (scope === 'qb') {
        const ready = (id) => VIDEOS.some((v) => v.id === id && !v.soon);
        if (a === 'soon') return done(say(lang, 'qb.soonNote'), true);
        await done();
        /* a type was picked: show its sample first */
        if (a === 't' && ready(b)) {
          if (!allow('qbs:' + u.id, LIMITS.videosPerDay * 3)) return ctx.reply(say(lang, 'limit'));
          if (studio.busy()) return ctx.reply(say(lang, 'busy'));
          return producer.sample(u, b);
        }
        /* "make it for my child": first which Qorbobo, then the name (older messages had qb:buy:<type>) */
        if ((a === 'c' || a === 'buy') && ready(b)) {
          await setFlow(u, { step: '', qbKind: b });
          const names = say(lang, 'qb.looks');
          const buttons = LOOKS.map((l, i) => ({ text: `${i + 1}. ${names[l]}`, callback_data: 'qb:l:' + l }));
          return studio.photo(ctx.chat.id, 'looks:v1:' + lang, () => lookGridJpeg(lang, names), { caption: say(lang, 'qb.look'), reply_markup: { inline_keyboard: pairs(buttons) } });
        }
        if (a === 'l' && LOOKS.includes(b) && u.flow && ready(u.flow.qbKind)) {
          await setFlow(u, { step: 'qb_name', qbLook: b });
          const child = u.flow && u.flow.child;
          return ctx.reply(say(lang, 'qb.name'), child ? { reply_markup: { inline_keyboard: [[{ text: say(lang, 'qb.nameSame', { name: child }), callback_data: 'qb:n' }]] } } : undefined);
        }
        if (a === 'n' && u.flow && u.flow.child && ready(u.flow.qbKind)) return makeQorbobo(ctx, u, u.flow.qbKind, u.flow.child, u.flow.qbLook);
        if (a === 'samples') return producer.pick(u);
        return null;
      }
      if (scope === 'pay' && a === 'x') {
        await done();
        if (await shop.cancel(u, Number(b))) return ctx.reply(say(lang, 'pay.cancelled'), { reply_markup: { inline_keyboard: [[{ text: say(lang, 'btn.menu'), callback_data: 'm:menu' }]] } });
        return null;
      }
      if (scope === 'del' && a === 'yes') {
        await done();
        await deleteUser(db, u);
        return ctx.reply(say(lang, 'delete.done'));
      }
      return done();
    } catch (e) {
      console.error('button failed', data, e.message);
      await done();
      return ctx.reply(say(lang, 'error')).catch(() => {});
    }
  });

  /* free: made right away. paid: made once the payment is confirmed. */
  async function makeQorbobo(ctx, u, kind, child, look) {
    const lang = u.lang;
    await setFlow(u, { child, step: '' });
    const price = PRODUCTS['video:' + kind];
    if (price && !owns(u, 'video:' + kind, child)) return buy(ctx, u, 'video:' + kind, child, { look: look || 'toshkent' });
    if (price) await ctx.reply(say(lang, 'qb.have'));
    else if (!allow('qb:' + u.id, LIMITS.videosPerDay)) return ctx.reply(say(lang, 'limit'));
    if (studio.busy()) return ctx.reply(say(lang, 'busy'));
    return producer.video(u, kind, child, look);
  }

  /* ---------- typed answers ---------- */
  bot.on('message:text', async (ctx, next) => {
    if (ctx.message.text.startsWith('/')) return next();
    if (ctx.chat.type !== 'private') return;
    const u = await me(ctx);
    const lang = u.lang;
    const step = (u.flow && u.flow.step) || '';
    const text = ctx.message.text;
    if (step === 'name' && !u.slug) {
      const name = cleanName(text, 24);
      if (name.length < 2 || moderate(name, { minLength: 0 }) !== 'ok') return ctx.reply(say(lang, 'name.bad'));
      return finishOnboarding(ctx, u, name);
    }
    /* Qorbobo works without a chest, so people who came from a shared video are not asked anything else */
    if (step === 'qb_name') {
      const child = cleanName(text, 24);
      if (child.length < 2 || moderate(child, { minLength: 0 }) !== 'ok') return ctx.reply(say(lang, 'name.bad'));
      const kind = VIDEOS.some((v) => v.id === u.flow.qbKind && !v.soon) ? u.flow.qbKind : 'ism';
      return makeQorbobo(ctx, u, kind, child, u.flow.qbLook);
    }
    if (!u.slug) return onboard(ctx, u);
    if (step === 'tb_name') {
      const name = cleanName(text, 24);
      if (name.length < 2 || moderate(name, { minLength: 0 }) !== 'ok') return ctx.reply(say(lang, 'name.bad'));
      await setFlow(u, { tb: Object.assign({}, u.flow.tb, { to: name }) });
      return askTone(ctx, u);
    }
    if (step === 'tb_text') {
      const body = cleanText(text, 260);
      if (body.length < 12 || moderate(body) !== 'ok') return ctx.reply(say(lang, 'tb.ownBad'));
      await setFlow(u, { tb: Object.assign({}, u.flow.tb, { text: body }), step: '' });
      return askDesign(ctx, u);
    }
    return menu(ctx, u);
  });

  /* ---------- share buttons: the chosen chat gets a picture or a video, not a bare link ---------- */
  bot.on('inline_query', async (ctx) => {
    const u = await loadUser(db, 'tg', ctx.from.id);
    let results = [];
    try { results = await producer.inlineResults(u, ctx.inlineQuery.query); } catch (e) { console.error('inline failed', e.message); }
    return ctx.answerInlineQuery(results, { cache_time: 0, is_personal: true }).catch((e) => console.error('inline answer failed', e.message));
  });

  /* ---------- receipts ---------- */
  async function onReceipt(ctx, fileId, kind) {
    if (ctx.chat.type !== 'private') return;
    const u = await me(ctx);
    const order = await shop.receipt(u, fileId, kind);
    if (order) return ctx.reply(say(u.lang, 'pay.got'));
    return null;
  }
  bot.on('message:photo', (ctx) => onReceipt(ctx, ctx.message.photo[ctx.message.photo.length - 1].file_id, 'photo'));
  bot.on('message:document', (ctx) => onReceipt(ctx, ctx.message.document.file_id, 'document'));

  /* ---------- admin ---------- */
  async function adminDecision(ctx, data) {
    if (!isAdmin(ctx.from.id)) return ctx.answerCallbackQuery().catch(() => {});
    const [, verdict, id] = data.split(':');
    const order = await shop.decide(Number(id), verdict === 'ok', ctx.from.id);
    if (!order) return ctx.answerCallbackQuery({ text: ADMIN.already, show_alert: true }).catch(() => {});
    await ctx.answerCallbackQuery().catch(() => {});
    const by = ctx.from.username ? '@' + ctx.from.username : ctx.from.first_name;
    const caption = ((ctx.callbackQuery.message && ctx.callbackQuery.message.caption) || '') + '\n\n' + (verdict === 'ok' ? ADMIN.okDone({ by }) : ADMIN.noDone({ by }));
    return ctx.editMessageCaption({ caption, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  }

  bot.command('stats', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return;
    const r = (await db.query(
      `SELECT (SELECT count(*) FROM users)::int AS users,
              (SELECT count(*) FROM users WHERE slug IS NOT NULL)::int AS chests,
              (SELECT count(*) FROM letters WHERE NOT hidden)::int AS letters,
              (SELECT count(*) FROM letters WHERE hidden)::int AS hidden,
              (SELECT count(*) FROM tabriks)::int AS cards,
              (SELECT count(*) FROM orders WHERE status = 'review')::int AS to_check,
              (SELECT count(*) FROM orders WHERE status = 'paid')::int AS paid_orders,
              (SELECT COALESCE(sum(amount), 0) FROM orders WHERE status = 'paid')::bigint AS paid_som,
              (SELECT count(*) FROM notif_jobs WHERE status = 'due')::int AS queue`)).rows[0];
    return ctx.reply(Object.entries(r).map(([k, v]) => k + ': ' + v).join('\n'));
  });

  bot.on('my_chat_member', async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    await db.query('UPDATE users SET can_write = $2 WHERE tg_id = $1', [ctx.chat.id, ctx.myChatMember.new_chat_member.status === 'member']);
  });

  bot.catch((err) => console.error('bot error', err.error && err.error.message ? err.error.message : err));
  return bot;
}

export { letterText };

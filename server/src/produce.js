/* Makes and delivers what people ask for in the bot: animated cards, Qorbobo videos, chest skins. */
import { say, greeting, TALK } from './texts.js';
import { VIDEOS, PRODUCTS, fmtSom } from './config.js';
import { randomId } from './auth.js';
import { createRequire } from 'node:module';

const Char = createRequire(import.meta.url)('../../web/js/character.js');
export const LOOKS = Char.ORDER;

export const VIDEO_ICON = { ism: '🎅', guvohnoma: '📜', sovga: '🎁', xat: '✉️', qongiroq: '📞' };
const SAMPLE_NAME = { uz: 'Madina', ru: 'Мадина', en: 'Madina' };

export function createProducer({ db, tg, studio, config, talker = null, log = console }) {
  const deep = (p) => `https://t.me/${config.botUsername}?${config.linkMode}=${p}`;
  const startLink = (p) => `https://t.me/${config.botUsername}?start=${p}`;
  const appUrl = (q) => (config.webUrl ? config.webUrl + '/' + (q || '') : null);
  const shareUrl = (link, text) => 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
  const menuRow = (lang) => [{ text: say(lang, 'btn.menu'), callback_data: 'm:menu' }];
  /* with inline mode on, "share" sends the real picture or video into the chat the person picks */
  const inlineShare = (text, query) => ({ text, switch_inline_query_chosen_chat: { query, allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true } });

  async function withNotice(chatId, text, work) {
    let note = null;
    try { note = await tg.sendMessage(chatId, text); } catch { /* the work matters more than the notice */ }
    try { return await work(); } finally { if (note && note.message_id) await tg.deleteMessage(chatId, note.message_id); }
  }

  const letterJob = (row) => ({ type: 'letter', data: { design: row.design, to: row.to_name, from: row.from_name, greeting: row.greeting, text: row.body } });

  /* spec: { rel, to, tone, text, design } */
  async function tabrik(u, spec) {
    const lang = u.lang;
    const who = spec.to || (say(lang, 'tb.envelope') || {})[spec.rel] || '';
    const id = randomId(10);
    const greet = greeting(lang, spec.rel, spec.to);
    const row = { design: spec.design, to_name: who, from_name: u.name || '', greeting: greet, body: spec.text };
    await db.query('INSERT INTO tabriks (id, user_id, to_name, from_name, greeting, body, design, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [id, u.id, who, row.from_name, greet, spec.text, spec.design, new Date(config.now())]);
    const rows = [];
    if (appUrl()) rows.push([{ text: say(lang, 'tb.live'), web_app: { url: appUrl('?t=' + id) }, style: 'primary' }]);
    rows.push([config.inlineMode ? inlineShare(say(lang, 'tb.share'), 't_' + id) : { text: say(lang, 'tb.shareLive'), url: shareUrl(deep('t_' + id), say(lang, 'tb.shareText')) }]);
    rows.push([{ text: say(lang, 'tb.again'), callback_data: 'm:tb' }, ...menuRow(lang)]);
    await withNotice(u.tg_id, say(lang, 'tb.making', { who }), () =>
      studio.video(u.tg_id, letterJob(row), { caption: say(lang, 'tb.ready', { who }), reply_markup: { inline_keyboard: rows } }));
    return id;
  }

  /* ---------- Qorbobo ---------- */
  const talkSpeech = (lang, name) => ({ lang, text: (TALK[lang] || TALK.uz)(name) });
  const priceOf = (kind) => PRODUCTS['video:' + kind] || 0;
  const priceText = (kind) => (priceOf(kind) ? fmtSom(priceOf(kind)) : '');

  /* The job for a video. By default Qorbobo is drawn in code (one of six looks) and speaks with the voice,
     his lips following every letter. TALK_MODE=photo uses the lip-synced photo clip from fal.ai instead. */
  const photoMode = () => config.talkMode === 'photo' && talker && talker.enabled();
  async function qorboboJob(lang, kind, name, { free = false, look } = {}) {
    if (photoMode()) {
      const job = { type: 'qorbobo', data: { kind, name, lang } };
      const clip = await talker.clip(talkSpeech(lang, name), { free });
      if (clip) { job.data.talk = clip.seconds; job.talkFile = clip.file; }
      return job;
    }
    const job = { type: 'qorbobo', data: { kind, name, lang, look: LOOKS.includes(look) ? look : 'toshkent' } };
    if (talker && talker.voiceEnabled()) {
      const sp = talkSpeech(lang, name);
      const v = await talker.speakTimed(sp, { free });
      if (v) {
        const start = 0.6;
        const vis = v.alignment ? Char.visemesFromAlignment(v.alignment, start) : Char.visemesFromText(sp.text, start, v.seconds);
        job.data.speech = { start, dur: Math.round(v.seconds * 100) / 100, vis, env: v.env };
        job.data.talk = Math.round((start + v.seconds + 0.9) * 100) / 100;
        job.voiceFile = v.file;
      }
    }
    return job;
  }
  const willWait = async (lang, name) => {
    if (!talker) return false;
    if (photoMode()) return !(await talker.has(talkSpeech(lang, name)));
    return talker.voiceEnabled() && !(await talker.hasTimed(talkSpeech(lang, name)));
  };

  /* the list of video types: one button each */
  function pickMarkup(lang) {
    const titles = say(lang, 'qb.titles');
    const rows = VIDEOS.map((v) => [{
      text: `${VIDEO_ICON[v.id] || '🎬'} ${titles[v.id]}${v.soon ? ' · ' + say(lang, 'qb.soon') : !v.price ? ' · ' + say(lang, 'qb.freeTag') : ''}`,
      callback_data: (v.soon ? 'qb:soon:' : 'qb:t:') + v.id,
      ...(v.soon ? {} : { style: v.price ? 'danger' : 'success' }),
    }]);
    rows.push(menuRow(lang));
    return { inline_keyboard: rows };
  }
  const pick = (u) => tg.sendMessage(u.tg_id, say(u.lang, 'qb.pick'), { reply_markup: pickMarkup(u.lang) });

  /* a sample of one type, with a button to make the same for your own child */
  async function sample(u, kind) {
    const lang = u.lang;
    const titles = say(lang, 'qb.titles');
    const name = SAMPLE_NAME[lang] || 'Madina';
    const caption = say(lang, 'qb.sample', { title: titles[kind], desc: (say(lang, 'qb.desc') || {})[kind] || '', price: priceText(kind) });
    const markup = { inline_keyboard: [
      [{ text: say(lang, 'qb.create', { price: priceText(kind) }), callback_data: 'qb:c:' + kind, style: priceOf(kind) ? 'danger' : 'success' }],
      [{ text: say(lang, 'qb.more'), callback_data: 'm:qb' }, ...menuRow(lang)],
    ] };
    const wait = await willWait(lang, name);
    const send = async () => studio.video(u.tg_id, await qorboboJob(lang, kind, name), { caption, reply_markup: markup });
    return withNotice(u.tg_id, wait ? say(lang, 'qb.makingTalk', { name }) : say(lang, 'qb.making', { name }), send);
  }

  async function video(u, kind, child, look) {
    const lang = u.lang;
    const titles = say(lang, 'qb.titles');
    const free = !priceOf(kind);
    const wait = await willWait(lang, child);
    return withNotice(u.tg_id, wait ? say(lang, 'qb.makingTalk', { name: child }) : say(lang, 'qb.making', { name: child }), async () => {
      const job = await qorboboJob(lang, kind, child, { free, look });
      const rows = [];
      if (config.inlineMode) rows.push([inlineShare(say(lang, 'qb.share'), 'v_' + studio.keyOf(job).slice(2))]);
      rows.push([{ text: say(lang, 'qb.more'), callback_data: 'm:qb' }, ...menuRow(lang)]);
      const caption = free ? say(lang, 'qb.free', { name: child }) : say(lang, 'qb.paid', { name: child, title: titles[kind] });
      return studio.video(u.tg_id, job, { caption, reply_markup: { inline_keyboard: rows } });
    });
  }

  /* Renders the samples ahead of time, so the first person to tap does not wait. */
  async function prewarm(langs = ['uz', 'ru', 'en']) {
    for (const lang of langs) {
      for (const v of VIDEOS.filter((x) => !x.soon)) {
        try { await studio.prepare(await qorboboJob(lang, v.id, SAMPLE_NAME[lang] || 'Madina')); } catch (e) { log.error('sample prewarm failed', lang, v.id, e.message); }
      }
    }
  }

  /* ---------- inline answers: what a shared button sends into a chat ---------- */
  async function inlineResults(u, query) {
    const lang = (u && u.lang) || 'uz';
    const q = String(query || '').trim();
    const out = [];
    let m;
    if ((m = /^t_([a-z0-9]{6,24})$/.exec(q))) {
      const row = (await db.query('SELECT id, to_name, from_name, greeting, body, design FROM tabriks WHERE id = $1', [m[1]])).rows[0];
      const fileId = row && await studio.fileId(studio.keyOf(letterJob(row)));
      if (fileId) {
        const kb = [[{ text: say(lang, 'tb.open'), url: deep('t_' + row.id) }]];
        out.push({ type: 'video', id: 't' + row.id, video_file_id: fileId, title: say(lang, 'tb.shareCaption'), caption: say(lang, 'tb.shareCaption'), reply_markup: { inline_keyboard: kb } });
      }
    } else if ((m = /^v_([a-f0-9]{32})$/.exec(q))) {
      const fileId = await studio.fileId('v:' + m[1]);
      if (fileId) out.push({ type: 'video', id: 'v' + m[1].slice(0, 20), video_file_id: fileId, title: say(lang, 'qb.share'), caption: '🎅 @' + config.botUsername, reply_markup: { inline_keyboard: [[{ text: say(lang, 'qb.shareBtn'), url: startLink('qb') }]] } });
    }
    if (!out.length && u && u.slug && config.webUrl) out.push(chestResult(u));
    return out;
  }
  const shareImageUrl = (u) => `${config.webUrl}/share/c/${u.slug}.jpg?v=${[u.letters_count || 0, u.skin, u.lang].join('-')}`;
  function chestResult(u) {
    const lang = u.lang;
    return {
      type: 'photo', id: 'c' + u.slug, photo_url: shareImageUrl(u), thumbnail_url: shareImageUrl(u), photo_width: 1200, photo_height: 900,
      title: say(lang, 'share.title', { name: u.name }), description: say(lang, 'share.sub'),
      caption: say(lang, 'share.caption', { name: u.name }),
      reply_markup: { inline_keyboard: [[{ text: say(lang, 'share.btn'), url: deep('c_' + u.slug) }]] },
    };
  }

  /* Hands over a paid order. */
  async function fulfil(u, order) {
    const [kind, id] = order.item.split(':');
    if (kind === 'skin') {
      await db.query('UPDATE users SET skin = $2 WHERE id = $1', [u.id, id]);
      if (u.tg_id) await tg.sendMessage(u.tg_id, say(u.lang, 'skin.ok'), { reply_markup: { inline_keyboard: [menuRow(u.lang)] } });
    } else if (kind === 'design') {
      const spec = order.payload && order.payload.tabrik;
      if (spec && u.tg_id) await tabrik(u, spec);
    } else if (kind === 'video') {
      if (u.tg_id) await video(u, id, order.detail, order.payload && order.payload.look);
    }
  }

  return { tabrik, video, sample, pick, pickMarkup, prewarm, inlineResults, chestResult, fulfil, deep, appUrl, shareUrl };
}

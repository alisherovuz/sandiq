/* Makes and delivers what people ask for in the bot: animated cards, Qorbobo videos, chest skins. */
import { say, greeting } from './texts.js';
import { VIDEOS, PRODUCTS, fmtSom } from './config.js';
import { randomId } from './auth.js';

const VIDEO_ICON = { ism: '🎅', guvohnoma: '📜', sovga: '🎁', xat: '✉️', gapiradi: '🗣', qongiroq: '📞' };

export function createProducer({ db, tg, studio, config, log = console }) {
  const deep = (p) => `https://t.me/${config.botUsername}?${config.linkMode}=${p}`;
  const appUrl = (q) => (config.webUrl ? config.webUrl + '/' + (q || '') : null);
  const shareUrl = (link, text) => 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
  const menuRow = (lang) => [{ text: say(lang, 'btn.menu'), callback_data: 'm:menu' }];

  async function withNotice(chatId, text, work) {
    let note = null;
    try { note = await tg.sendMessage(chatId, text); } catch { /* the work matters more than the notice */ }
    try { return await work(); } finally { if (note && note.message_id) await tg.deleteMessage(chatId, note.message_id); }
  }

  /* spec: { rel, to, tone, text, design } */
  async function tabrik(u, spec) {
    const lang = u.lang;
    const who = spec.to || (say(lang, 'tb.envelope') || {})[spec.rel] || '';
    const id = randomId(10);
    const greet = greeting(lang, spec.rel, spec.to);
    await db.query('INSERT INTO tabriks (id, user_id, to_name, from_name, greeting, body, design, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [id, u.id, who, u.name || '', greet, spec.text, spec.design, new Date(config.now())]);
    const live = deep('t_' + id);
    const rows = [];
    if (appUrl()) rows.push([{ text: say(lang, 'tb.live'), web_app: { url: appUrl('?t=' + id) }, style: 'primary' }]);
    rows.push([{ text: say(lang, 'tb.shareLive'), url: shareUrl(live, say(lang, 'tb.shareText')) }]);
    rows.push([{ text: say(lang, 'tb.again'), callback_data: 'm:tb' }, ...menuRow(lang)]);
    const job = { type: 'letter', data: { design: spec.design, to: who, from: u.name || '', greeting: greet, text: spec.text } };
    await withNotice(u.tg_id, say(lang, 'tb.making', { who }), () =>
      studio.video(u.tg_id, job, { caption: say(lang, 'tb.ready', { who }), reply_markup: { inline_keyboard: rows } }));
    return id;
  }

  function upsell(lang, child) {
    const titles = say(lang, 'qb.titles');
    const rows = [];
    for (const v of VIDEOS) {
      if (!v.price) continue;
      if (v.soon) rows.push([{ text: `${VIDEO_ICON[v.id]} ${titles[v.id]} · ${say(lang, 'qb.soon')}`, callback_data: 'qb:soon:' + v.id }]);
      else rows.push([{ text: `${VIDEO_ICON[v.id]} ${titles[v.id]} · ${fmtSom(PRODUCTS['video:' + v.id])}`, callback_data: 'qb:buy:' + v.id, style: 'danger' }]);
    }
    rows.splice(3, 0, [{ text: say(lang, 'qb.samples'), callback_data: 'qb:samples' }]);
    rows.push([{ text: say(lang, 'qb.other'), callback_data: 'm:qb' }, ...menuRow(lang)]);
    return { inline_keyboard: rows };
  }

  async function video(u, kind, child) {
    const lang = u.lang;
    const titles = say(lang, 'qb.titles');
    const job = { type: 'qorbobo', data: { kind, name: child, lang } };
    const free = kind === 'ism';
    const caption = free ? say(lang, 'qb.free', { name: child }) : say(lang, 'qb.paid', { name: child, title: titles[kind] });
    const markup = free ? upsell(lang, child) : { inline_keyboard: [[{ text: say(lang, 'qb.other'), callback_data: 'm:qb' }, ...menuRow(lang)]] };
    await withNotice(u.tg_id, say(lang, 'qb.making', { name: child }), () => studio.video(u.tg_id, job, { caption, reply_markup: markup }));
  }

  const SAMPLE_NAME = { uz: 'Madina', ru: 'Мадина', en: 'Madina' };
  async function samples(u) {
    const lang = u.lang;
    const titles = say(lang, 'qb.titles');
    for (const v of VIDEOS.filter((x) => x.price && !x.soon)) {
      const job = { type: 'qorbobo', data: { kind: v.id, name: SAMPLE_NAME[lang] || 'Madina', lang } };
      await studio.video(u.tg_id, job, {
        caption: say(lang, 'qb.samplesCaption', { title: titles[v.id] }),
        reply_markup: { inline_keyboard: [[{ text: `${VIDEO_ICON[v.id]} ${titles[v.id]} · ${fmtSom(PRODUCTS['video:' + v.id])}`, callback_data: 'qb:buy:' + v.id, style: 'danger' }]] },
      });
    }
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
      if (u.tg_id) await video(u, id, order.detail);
    }
  }

  return { tabrik, video, samples, fulfil, upsell, deep, appUrl, shareUrl };
}

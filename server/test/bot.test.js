import test from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from 'grammy';
import { setup } from './helpers.js';
import { buildBot, tgFacade } from '../src/bot.js';
import { createStudio } from '../src/studio.js';
import { createShop } from '../src/shop.js';
import { createProducer } from '../src/produce.js';

/* The real bot, studio, shop and producer. Telegram's network is a recorder; videos are not really rendered. */
async function world(s) {
  const bot = new Bot(s.config.botToken);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Sandiq', username: 'sandiq_app', can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false };
  const calls = [];
  let mid = 100;
  bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload });
    mid += 1;
    return { ok: true, result: method.startsWith('send') ? { message_id: mid, chat: { id: payload.chat_id }, date: 1, photo: [{ file_id: 'ph' + mid }], video: { file_id: 'vid' + mid } } : true };
  });
  const jobs = [];
  const crypto = await import('node:crypto');
  const renderer = { keyOf: (job) => crypto.createHash('sha256').update(JSON.stringify(job)).digest('hex').slice(0, 32), get: async (job) => { jobs.push(job); return { file: '/tmp/fake.mp4' }; }, queued: () => 0 };
  const tg = tgFacade(bot);
  const studio = createStudio({ db: s.db, tg, renderer, log: { error() {} } });
  const producer = createProducer({ db: s.db, tg, studio, config: s.config });
  const shop = createShop({ db: s.db, tg, config: s.config, fulfil: producer.fulfil, log: { error() {} } });
  buildBot({ bot, config: s.config, db: s.db, tg, studio, shop, producer });
  let n = 0;
  const names = {};
  const from = (id, lang = 'uz', name) => { if (name) names[id] = name; return { id, is_bot: false, first_name: names[id] || 'U' + id, language_code: lang, username: id === 900 ? 'boss' : undefined }; };
  const say = (id, text, lang, name) => bot.handleUpdate({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id, type: 'private' }, from: from(id, lang, name), text, entities: text.startsWith('/') ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] : [] } });
  const tap = (id, data, extraMsg = {}) => bot.handleUpdate({ update_id: ++n, callback_query: { id: 'cb' + n, from: from(id), chat_instance: 'x', data, message: Object.assign({ message_id: 7, date: 1, chat: { id, type: 'private' } }, extraMsg) } });
  const photo = (id) => bot.handleUpdate({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id, type: 'private' }, from: from(id), photo: [{ file_id: 'small', file_unique_id: 'a', width: 90, height: 90 }, { file_id: 'receipt-' + id, file_unique_id: 'b', width: 900, height: 1600 }] } });
  const sent = (method) => calls.filter((c) => c.method === method);
  const last = (method) => sent(method).at(-1);
  const keyboard = (c) => (c.payload.reply_markup && c.payload.reply_markup.inline_keyboard) || [];
  const buttons = (c) => keyboard(c).flat();
  return { bot, calls, jobs, say, tap, photo, sent, last, keyboard, buttons, user: async (id) => (await s.db.query('SELECT * FROM users WHERE tg_id = $1', [id])).rows[0] };
}

async function onboard(w, id, lang = 'uz', name) {
  await w.say(id, '/start', lang, name);
  await w.tap(id, 'o:l:' + lang);
  await w.tap(id, 'o:r:samarqand');
  await w.tap(id, 'o:n');
}

test('first visit: language, region and name are asked in the chat, then the menu shows your own chest', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await w.say(500, '/start', 'ru', 'Nurbek');
    assert.match(w.last('sendMessage').payload.text, /Choose a language/);
    await w.tap(500, 'o:l:uz');
    assert.equal(w.last('sendMessage').payload.text, 'Qaysi viloyatdansiz?');
    assert.equal(w.buttons(w.last('sendMessage')).length, 14);
    await w.tap(500, 'o:r:samarqand');
    assert.match(w.last('sendMessage').payload.text, /^Ismingiz Nurbek\./);
    await w.tap(500, 'o:n');
    const u = await w.user(500);
    assert.match(u.slug, /^[a-z2-9]{6}$/);
    assert.deepEqual([u.name, u.region, u.lang], ['Nurbek', 'samarqand', 'uz']);

    const menu = w.last('sendPhoto');
    assert.match(menu.payload.caption, /^Salom, Nurbek!/);
    const b = w.buttons(menu);
    assert.deepEqual(b.map((x) => x.text), ["🎁 Sandig'imni ochish", '💌 Tabrik yasash', '🎅 Qorbobodan video', "🔗 Do'stlarga yuborish", "🌐 Til: O'zbekcha"]);
    assert.deepEqual(b.slice(0, 3).map((x) => x.style), ['primary', 'success', 'danger']);
    assert.equal(b[0].web_app.url, 'https://sandiq.test/');
    assert.ok(b[3].url.includes(encodeURIComponent('https://t.me/sandiq_app?startapp=c_' + u.slug)));

    /* the second menu reuses the uploaded banner instead of drawing and uploading it again */
    await w.say(500, '/start');
    assert.equal(typeof menu.payload.photo, 'object', 'the first banner is drawn and uploaded');
    assert.match(w.last('sendPhoto').payload.photo, /^ph\d+$/, 'the next one reuses Telegram\'s file id');
  } finally { await s.close(); }
});

test('a typed name is used when the Telegram name is not wanted; rude names are refused', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await w.say(501, '/start', 'uz', 'X');
    await w.tap(501, 'o:l:uz');
    await w.tap(501, 'o:r:buxoro');
    assert.match(w.last('sendMessage').payload.text, /^Ismingizni yozing/);
    await w.say(501, 'сука');
    assert.match(w.last('sendMessage').payload.text, /odobli/);
    await w.say(501, 'Madina');
    assert.equal((await w.user(501)).name, 'Madina');
  } finally { await s.close(); }
});

test('tabrik: who, name, tone and text are asked in the chat; a free design comes back as an animated video with a live link', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await onboard(w, 600, 'uz', 'Nurbek');
    await w.tap(600, 'm:tb');
    assert.equal(w.last('sendMessage').payload.text, 'Tabrik kimga?');
    assert.deepEqual(w.buttons(w.last('sendMessage')).map((x) => x.callback_data), ['tb:r:ona', 'tb:r:ota', 'tb:r:dost', 'tb:r:sevgili', 'tb:r:ustoz', 'tb:r:hamkasb']);
    await w.tap(600, 'tb:r:dost');
    await w.say(600, 'Madina');
    assert.equal(w.last('sendMessage').payload.text, 'Qanday ohangda?');
    await w.tap(600, 'tb:t:fun');
    const first = w.last('sendMessage').payload.text;
    assert.match(first, /^Tabrik matni:/);
    await w.tap(600, 'tb:x:new');
    const edited = w.last('editMessageText').payload.text;
    assert.notEqual(edited, first, '"another one" changes the text');
    await w.tap(600, 'tb:x:ok');
    const grid = w.last('sendPhoto');
    assert.match(grid.payload.caption, /^Dizaynni tanlang/);
    assert.deepEqual(w.buttons(grid).map((x) => x.text), ['1. Qishki tong', '2. Kraft', '3. Adras', "4. Rishton · 4 900 so'm", "5. Oltin · 4 900 so'm", "6. Anor · 4 900 so'm"]);
    await w.tap(600, 'tb:d:adras');

    assert.equal(w.jobs.length, 1);
    const job = w.jobs[0];
    assert.equal(job.type, 'letter');
    assert.deepEqual([job.data.design, job.data.to, job.data.from, job.data.greeting], ['adras', 'Madina', 'Nurbek', 'Aziz Madina,']);
    assert.equal(job.data.text, edited.split('\n\n')[1]);
    const video = w.last('sendVideo');
    assert.match(video.payload.caption, /^Madina uchun tabrik tayyor!/);
    const t = (await s.db.query('SELECT * FROM tabriks')).rows[0];
    const b = w.buttons(video);
    assert.equal(b[0].web_app.url, 'https://sandiq.test/?t=' + t.id);
    assert.ok(b[1].url.includes(encodeURIComponent('https://t.me/sandiq_app?startapp=t_' + t.id)));
    assert.equal(w.sent('deleteMessage').length, 1, 'the "making it" note is removed afterwards');

    /* the live link opens in the mini app with everything it needs */
    const live = await s.call('GET', '/api/init?t=' + t.id);
    assert.deepEqual(live.json.tabrik, { to: 'Madina', from: 'Nurbek', greeting: 'Aziz Madina,', text: job.data.text, design: 'adras' });
  } finally { await s.close(); }
});

test('a paid design: card payment, receipt to the admin chat, approval, then the card arrives by itself', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await onboard(w, 610, 'uz', 'Nurbek');
    await w.tap(610, 'm:tb');
    await w.tap(610, 'tb:r:ona');
    await w.tap(610, 'tb:n:-');
    await w.tap(610, 'tb:t:warm');
    await w.tap(610, 'tb:x:ok');
    await w.tap(610, 'tb:d:oltin');
    const offer = w.last('sendMessage').payload;
    assert.match(offer.text, /^Oltin dizayni\nNarxi: 4 900 so'm/);
    assert.match(offer.text, /8600 1234 5678 9012\nN\. Alisherov/);
    const code = offer.text.match(/Buyurtma raqami: (S[A-Z2-9]{6})/)[1];
    assert.equal(w.jobs.length, 0, 'nothing is made before payment');

    await w.photo(610);
    assert.match(w.last('sendMessage').payload.text, /^Chek qabul qilindi/);
    const admin = w.last('sendPhoto');
    assert.equal(admin.payload.chat_id, -100500);
    assert.equal(admin.payload.photo, 'receipt-610');
    assert.match(admin.payload.caption, new RegExp('^🧾 ' + code + '\\nOltin dizayni\\n4 900 so\'m'));
    const order = (await s.db.query('SELECT * FROM orders WHERE code = $1', [code])).rows[0];
    assert.equal(order.status, 'review');

    await w.tap(611, 'adm:ok:' + order.id);
    assert.equal((await s.db.query('SELECT status FROM orders WHERE id = $1', [order.id])).rows[0].status, 'review', 'only admins decide');
    await w.tap(900, 'adm:ok:' + order.id, { caption: admin.payload.caption });
    await w.tap(900, 'adm:no:' + order.id);
    assert.equal((await s.db.query('SELECT status FROM orders WHERE id = $1', [order.id])).rows[0].status, 'paid', 'the first decision stands');
    assert.match(w.last('editMessageCaption').payload.caption, /✅ Tasdiqlandi \(@boss\)$/);

    assert.equal(w.jobs.length, 1);
    assert.deepEqual([w.jobs[0].data.design, w.jobs[0].data.to, w.jobs[0].data.greeting], ['oltin', 'Onajonimga', 'Aziz onajonim,']);
    assert.match(w.last('sendVideo').payload.caption, /^Onajonimga uchun tabrik tayyor!/);

    /* the design now belongs to this person */
    await w.tap(610, 'm:tb');
    await w.tap(610, 'tb:r:dost');
    await w.tap(610, 'tb:n:-');
    await w.tap(610, 'tb:t:respect');
    await w.tap(610, 'tb:x:ok');
    assert.equal(w.buttons(w.last('sendPhoto'))[4].text, '5. Oltin');
    await w.tap(610, 'tb:d:oltin');
    assert.equal(w.jobs.length, 2);
  } finally { await s.close(); }
});

test('Qorbobo: the first video is free with the child\'s name, then paid ones are offered; a rejected payment is explained', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await onboard(w, 620, 'uz', 'Nurbek');
    await w.tap(620, 'm:qb');
    assert.match(w.last('sendMessage').payload.text, /^Farzandingizning ismi nima\?/);
    await w.say(620, 'Soliha');
    assert.deepEqual(w.jobs[0], { type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz' } });
    const v = w.last('sendVideo');
    assert.match(v.payload.caption, /^Soliha uchun Qorbobo videosi tayyor! Bu bepul\./);
    assert.deepEqual(w.buttons(v).map((x) => x.callback_data), ['qb:buy:guvohnoma', 'qb:buy:sovga', 'qb:buy:xat', 'qb:samples', 'qb:soon:gapiradi', 'qb:soon:qongiroq', 'm:qb', 'm:menu']);
    assert.equal(w.buttons(v)[0].text, "📜 Yaxshi bola guvohnomasi · 9 900 so'm");

    await w.tap(620, 'qb:samples');
    assert.deepEqual(w.jobs.slice(1).map((j) => [j.data.kind, j.data.name]), [['guvohnoma', 'Madina'], ['sovga', 'Madina'], ['xat', 'Madina']]);

    await w.tap(620, 'qb:soon:gapiradi');
    assert.equal(w.last('answerCallbackQuery').payload.show_alert, true);

    await w.tap(620, 'qb:buy:sovga');
    assert.match(w.last('sendMessage').payload.text, /^Sovg'a qutisi \(Soliha uchun\)\nNarxi: 14 900 so'm/);
    await w.photo(620);
    const order = (await s.db.query("SELECT * FROM orders WHERE item = 'video:sovga'")).rows[0];
    await w.tap(900, 'adm:no:' + order.id);
    assert.match(w.last('sendMessage').payload.text, /^To'lov tasdiqlanmadi: Sovg'a qutisi\./);
    assert.equal(w.jobs.length, 4, 'nothing made for a rejected payment');
  } finally { await s.close(); }
});

test('invite links, buying the gold chest from the mini app, deleting data, blocking and admin stats', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await onboard(w, 630, 'uz', 'Nurbek');
    const owner = await w.user(630);

    await w.say(631, '/start c_' + owner.slug, 'uz', 'Madina');
    const invite = w.last('sendMessage');
    assert.match(invite.payload.text, /^Nurbek sizni sandig'iga xat tashlashga chaqirdi/);
    assert.equal(w.buttons(invite)[0].web_app.url, 'https://sandiq.test/?c=' + owner.slug);
    await w.tap(631, 'o:l:uz'); await w.tap(631, 'o:r:buxoro'); await w.tap(631, 'o:n');
    assert.equal((await w.user(631)).ref_user_id, owner.id);

    await w.say(630, '/start buy_skin_zar');
    assert.match(w.last('sendMessage').payload.text, /^Oltin sandiq\nNarxi: 9 900 so'm/);
    await w.photo(630);
    const order = (await s.db.query("SELECT * FROM orders WHERE item = 'skin:zar'")).rows[0];
    await w.tap(900, 'adm:ok:' + order.id);
    assert.equal((await w.user(630)).skin, 'zar');
    assert.deepEqual((await s.call('GET', '/api/init', { as: s.tma(630) })).json.me.skins.includes('zar'), true);

    await w.say(630, '/stats');
    assert.equal(w.last('sendMessage').payload.text.startsWith('users:'), false, 'not an admin');
    await w.say(900, '/stats');
    assert.match(w.last('sendMessage').payload.text, /chests: 2/);
    assert.match(w.last('sendMessage').payload.text, /paid_som: 9900/);

    await w.bot.handleUpdate({ update_id: 9999, my_chat_member: { chat: { id: 631, type: 'private' }, from: { id: 631, is_bot: false, first_name: 'M' }, date: 1, old_chat_member: { status: 'member', user: w.bot.botInfo }, new_chat_member: { status: 'kicked', user: w.bot.botInfo, until_date: 0 } } });
    assert.equal((await w.user(631)).can_write, false);

    await w.say(631, '/delete');
    await w.tap(631, 'del:yes');
    assert.equal(await w.user(631), undefined);
  } finally { await s.close(); }
});

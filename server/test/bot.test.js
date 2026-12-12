import test from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from 'grammy';
import { setup } from './helpers.js';
import { buildBot, tgFacade } from '../src/bot.js';
import { createStudio } from '../src/studio.js';
import { createShop } from '../src/shop.js';
import { createProducer } from '../src/produce.js';
import { buildApp } from '../src/app.js';

/* The real bot, studio, shop and producer. Telegram's network is a recorder; videos are not really rendered. */
async function world(s, { talker = null } = {}) {
  const bot = new Bot(s.config.botToken);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Sandiq', username: 'sandiq_app', can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false };
  const calls = [];
  let mid = 100;
  bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload });
    mid += 1;
    if (method === 'savePreparedInlineMessage') return { ok: true, result: { id: 'prep-' + mid, expiration_date: 99 } };
    return { ok: true, result: method.startsWith('send') ? { message_id: mid, chat: { id: payload.chat_id }, date: 1, photo: [{ file_id: 'ph' + mid }], video: { file_id: 'vid' + mid } } : true };
  });
  const jobs = [];
  const crypto = await import('node:crypto');
  const renderer = { keyOf: (job) => crypto.createHash('sha256').update(JSON.stringify(job)).digest('hex').slice(0, 32), get: async (job) => { jobs.push(job); return { file: '/tmp/fake.mp4' }; }, queued: () => 0 };
  const tg = tgFacade(bot);
  const studio = createStudio({ db: s.db, tg, renderer, log: { error() {} } });
  const producer = createProducer({ db: s.db, tg, studio, config: s.config, talker, log: { error() {} } });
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
  const inline = (id, query) => bot.handleUpdate({ update_id: ++n, inline_query: { id: 'iq' + n, from: from(id), query, offset: '' } });
  return { bot, calls, jobs, say, tap, photo, inline, tg, producer, shop, sent, last, keyboard, buttons, user: async (id) => (await s.db.query('SELECT * FROM users WHERE tg_id = $1', [id])).rows[0] };
}

async function onboard(w, id, lang = 'uz', name) {
  await w.say(id, '/start', lang, name);
  await w.tap(id, 'o:l:' + lang);
  await w.tap(id, 'o:n');
}

test('first visit: only language and name are asked, then the menu presents everything the bot does', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await w.say(500, '/start', 'ru', 'Nurbek');
    assert.match(w.last('sendMessage').payload.text, /Choose a language/);
    await w.tap(500, 'o:l:uz');
    assert.match(w.last('sendMessage').payload.text, /^Ismingiz Nurbek\./, 'no region question');
    await w.tap(500, 'o:n');
    const u = await w.user(500);
    assert.match(u.slug, /^[a-z2-9]{6}$/);
    assert.deepEqual([u.name, u.region, u.lang], ['Nurbek', null, 'uz']);

    const menu = w.last('sendPhoto');
    assert.match(menu.payload.caption, /^Salom, Nurbek! 🎄\n\nSandiq: Yangi yil uchun hammasi bir joyda\./);
    assert.match(menu.payload.caption, /Qorbobo farzandingizga ismini aytib video yuboradi/);
    assert.match(menu.payload.caption, /jonli, animatsiyali tabrik/);
    assert.match(menu.payload.caption, /Tez orada: Telegram akkauntingiz va kanalingiz uchun 2026 yakuni/);
    const b = w.buttons(menu);
    assert.deepEqual(b.map((x) => x.text), ['🎅 Qorbobodan video', '💌 Jonli tabrik yasash', "🎁 Xatlar sandig'im", '📊 2026 yakunim', "🌐 Til: O'zbekcha"]);
    assert.deepEqual(b.slice(0, 3).map((x) => x.style), ['danger', 'success', 'primary']);
    assert.equal(b[2].web_app.url, 'https://sandiq.test/');
    assert.equal(b.some((x) => x.url), false, 'no share link in the menu');
    await w.tap(500, 'm:recap');
    assert.equal(w.last('answerCallbackQuery').payload.show_alert, true);
    assert.match(w.last('answerCallbackQuery').payload.text, /^Tez orada/);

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

test('Qorbobo: one button per video type, each shows its sample, then "make it for my child" asks the name and the price', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await onboard(w, 620, 'uz', 'Nurbek');
    await w.tap(620, 'm:qb');
    const list = w.last('sendMessage');
    assert.match(list.payload.text, /^🎅 Qorbobo qaysi videoni yuborsin\?/);
    assert.deepEqual(w.buttons(list).map((x) => x.callback_data), ['qb:t:ism', 'qb:t:guvohnoma', 'qb:t:sovga', 'qb:t:xat', 'qb:soon:qongiroq', 'm:menu']);
    assert.deepEqual(w.buttons(list).map((x) => x.text).slice(0, 2), ['🎅 Ismingni bilaman · bepul', '📜 Yaxshi bola guvohnomasi']);
    assert.equal(w.jobs.length, 0, 'no prices and no videos under the list');

    /* a paid type: its sample, with a button to make the same one */
    await w.tap(620, 'qb:t:guvohnoma');
    assert.deepEqual(w.jobs[0], { type: 'qorbobo', data: { kind: 'guvohnoma', name: 'Madina', lang: 'uz', look: 'toshkent' } });
    const sample = w.last('sendVideo');
    assert.match(sample.payload.caption, /^Namuna: "Yaxshi bola guvohnomasi"\n\nQorbobo tabriklaydi/);
    assert.match(sample.payload.caption, /Narxi: 9 900 so'm\./);
    assert.deepEqual(w.buttons(sample).map((x) => [x.text, x.callback_data]), [["✨ Farzandim uchun yaratish · 9 900 so'm", 'qb:c:guvohnoma'], ['🎬 Boshqa videolar', 'm:qb'], ['🏠 Bosh menyu', 'm:menu']]);

    /* the free one: sample, then the name, then the video at once */
    await w.tap(620, 'qb:t:ism');
    assert.equal(w.buttons(w.last('sendVideo'))[0].text, '✨ Bepul yaratish');
    await w.tap(620, 'qb:c:ism');
    /* which Qorbobo: a picture of six looks, one button each */
    const grid = w.last('sendPhoto');
    assert.match(grid.payload.caption, /^Qaysi Qorbobo kelsin\?/);
    assert.deepEqual(w.buttons(grid).map((x) => x.callback_data), ['qb:l:toshkent', 'qb:l:otkritka', 'qb:l:bolajon', 'qb:l:olov', 'qb:l:kumush', 'qb:l:ayaz']);
    assert.equal(w.buttons(grid)[0].text, '1. Toshkent Qorbobosi');
    await w.tap(620, 'qb:l:otkritka');
    assert.match(w.last('sendMessage').payload.text, /^Farzandingizning ismi nima\?/);
    await w.say(620, 'Soliha');
    assert.deepEqual(w.jobs.at(-1), { type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz', look: 'otkritka' } });
    const v = w.last('sendVideo');
    assert.match(v.payload.caption, /^Soliha uchun Qorbobo videosi tayyor!/);
    assert.deepEqual(w.buttons(v).map((x) => x.callback_data), ['m:qb', 'm:menu']);

    await w.tap(620, 'qb:soon:qongiroq');
    assert.equal(w.last('answerCallbackQuery').payload.show_alert, true);

    /* a paid one for the same child: the name is one tap, then the card payment */
    const made = w.jobs.length;
    await w.tap(620, 'qb:c:sovga');
    await w.tap(620, 'qb:l:kumush');
    assert.deepEqual(w.buttons(w.last('sendMessage')).map((x) => [x.text, x.callback_data]), [['🧒 Soliha uchun', 'qb:n']]);
    await w.tap(620, 'qb:n');
    assert.match(w.last('sendMessage').payload.text, /^Sovg'a qutisi \(Soliha uchun\)\nNarxi: 14 900 so'm/);
    await w.photo(620);
    const order = (await s.db.query("SELECT * FROM orders WHERE item = 'video:sovga'")).rows[0];
    await w.tap(900, 'adm:no:' + order.id);
    assert.match(w.last('sendMessage').payload.text, /^To'lov tasdiqlanmadi: Sovg'a qutisi\./);
    assert.equal(w.jobs.length, made, 'nothing made for a rejected payment');

    /* a typed name for a paid type, approved: the video is made and sent by itself */
    await w.tap(620, 'qb:buy:xat');
    await w.tap(620, 'qb:l:ayaz');
    await w.say(620, 'Ali');
    assert.match(w.last('sendMessage').payload.text, /^Qorbobo xati \(Ali uchun\)/);
    await w.photo(620);
    const o2 = (await s.db.query("SELECT * FROM orders WHERE item = 'video:xat'")).rows[0];
    await w.tap(900, 'adm:ok:' + o2.id);
    assert.deepEqual(w.jobs.at(-1).data, { kind: 'xat', name: 'Ali', lang: 'uz', look: 'ayaz' });
    assert.deepEqual(o2.payload, { look: 'ayaz' }, 'the look waits in the order until the payment is approved');
    assert.match(w.last('sendVideo').payload.caption, /^Ali uchun "Qorbobo xati" tayyor!/);
  } finally { await s.close(); }
});

test('Qorbobo from a shared video: /start qb opens the video list for a new person without asking anything else', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    await w.say(640, '/start qb', 'ru', 'Olga');
    assert.match(w.last('sendMessage').payload.text, /^🎅 Какое видео пришлёт Корбобо\?/);
    await w.tap(640, 'qb:c:ism');
    assert.match(w.last('sendPhoto').payload.caption, /^Какой Корбобо придёт\?/);
    await w.tap(640, 'qb:l:bolajon');
    await w.say(640, 'Миша');
    assert.deepEqual(w.jobs.at(-1).data, { kind: 'ism', name: 'Миша', lang: 'ru', look: 'bolajon' });
    assert.equal((await w.user(640)).slug, null, 'no chest was needed');
  } finally { await s.close(); }
});

test('talking Qorbobo drawn in code: the voice timing becomes mouth shapes, and the wait note says so', async () => {
  const s = await setup();
  try {
    const asked = [];
    const letters = [...'Salom, Soliha'];
    const talker = {
      enabled: () => false, voiceEnabled: () => true, hasTimed: async () => false,
      speakTimed: async (speech, o) => { asked.push([speech, o]); return { file: '/tmp/voice-x.audio', seconds: 6.5, env: '0369963000', alignment: { characters: letters, character_start_times_seconds: letters.map((c, i) => i * 0.1), character_end_times_seconds: letters.map((c, i) => (i + 1) * 0.1) } }; },
    };
    const w = await world(s, { talker });
    await onboard(w, 650, 'uz', 'Nurbek');
    await w.tap(650, 'qb:c:ism'); await w.tap(650, 'qb:l:olov');
    await w.say(650, 'Soliha');
    assert.equal(asked.at(-1)[0].text, "Assalomu alaykum, Solihajon! Men Qorboboman. Chimyon tog'laridan senga salom olib keldim. Soliha, bu yil sen juda yaxshi bola bo'lding, men hammasini ko'rib turdim. Yangi yiling muborak bo'lsin, Solihajon!");
    assert.deepEqual(asked.at(-1)[1], { free: true });
    const job = w.jobs.at(-1);
    assert.equal(job.voiceFile, '/tmp/voice-x.audio');
    assert.equal(job.data.look, 'olov');
    assert.equal(job.data.talk, 8);
    assert.equal(job.data.speech.start, 0.6);
    assert.equal(job.data.speech.env, '0369963000');
    assert.deepEqual(job.data.speech.vis.slice(0, 4), [[0.6, 'i'], [0.7, 'a'], [0.8, 'l'], [0.9, 'o']]);
    assert.ok(w.sent('sendMessage').some((c) => /ismini aytib gapiryapti/.test(c.payload.text)));
  } finally { await s.close(); }
});

test('TALK_MODE=photo: the lip-synced photo clip is used instead of the drawing', async () => {
  const s = await setup({ talkMode: 'photo' });
  try {
    const talker = { enabled: () => true, voiceEnabled: () => true, has: async () => true, clip: async () => ({ file: '/tmp/talk-x.mp4', seconds: 5.6 }) };
    const w = await world(s, { talker });
    await onboard(w, 652, 'uz', 'Nurbek');
    await w.tap(652, 'qb:c:ism'); await w.tap(652, 'qb:l:toshkent');
    await w.say(652, 'Soliha');
    assert.deepEqual(w.jobs.at(-1), { type: 'qorbobo', data: { kind: 'ism', name: 'Soliha', lang: 'uz', talk: 5.6 }, talkFile: '/tmp/talk-x.mp4' });
  } finally { await s.close(); }
});

test('sharing: with inline mode the buttons send the real video or picture into the chosen chat', async () => {
  const s = await setup();
  try {
    const w = await world(s);
    s.config.inlineMode = true;
    await onboard(w, 660, 'uz', 'Nurbek');
    const me = await w.user(660);

    /* a Qorbobo video: "send to family" carries the video itself */
    await w.tap(660, 'qb:c:ism'); await w.tap(660, 'qb:l:toshkent');
    await w.say(660, 'Soliha');
    const share = w.buttons(w.last('sendVideo'))[0];
    assert.equal(share.text, '📤 Oilaga yuborish');
    assert.match(share.switch_inline_query_chosen_chat.query, /^v_[a-f0-9]{32}$/);
    await w.inline(661, share.switch_inline_query_chosen_chat.query);
    let r = w.last('answerInlineQuery').payload.results;
    assert.equal(r.length, 1);
    assert.equal(r[0].type, 'video');
    assert.match(r[0].video_file_id, /^vid\d+$/);
    assert.equal(r[0].reply_markup.inline_keyboard[0][0].url, 'https://t.me/sandiq_app?start=qb');

    /* a tabrik: the card video with a button that opens it live */
    await w.tap(660, 'm:tb'); await w.tap(660, 'tb:r:ona'); await w.tap(660, 'tb:n:-'); await w.tap(660, 'tb:t:warm'); await w.tap(660, 'tb:x:ok'); await w.tap(660, 'tb:d:tong');
    const t = (await s.db.query('SELECT id FROM tabriks')).rows[0];
    const tb = w.buttons(w.last('sendVideo')).find((x) => x.switch_inline_query_chosen_chat);
    assert.equal(tb.switch_inline_query_chosen_chat.query, 't_' + t.id);
    await w.inline(660, 't_' + t.id);
    r = w.last('answerInlineQuery').payload.results;
    assert.equal(r[0].type, 'video');
    assert.equal(r[0].reply_markup.inline_keyboard[0][0].url, 'https://t.me/sandiq_app?startapp=t_' + t.id);

    /* my chest: a picture with my name and a button to drop a letter */
    await w.inline(660, '');
    r = w.last('answerInlineQuery').payload.results;
    assert.equal(r[0].type, 'photo');
    assert.match(r[0].photo_url, new RegExp('^https://sandiq.test/share/c/' + me.slug + '\\.jpg\\?v='));
    assert.match(r[0].caption, /^Nurbek sandig'iga xat tashla/);
    assert.equal(r[0].reply_markup.inline_keyboard[0][0].url, 'https://t.me/sandiq_app?startapp=c_' + me.slug);

    /* the mini app asks the server for a prepared message, and the picture is served */
    const app = await buildApp({ db: s.db, config: s.config, notifier: s.notifier, shop: w.shop, tg: w.tg, producer: w.producer });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/share', headers: { authorization: s.tma(660) }, payload: {} });
      assert.equal(res.statusCode, 200);
      assert.match(res.json().id, /^prep-\d+$/);
      const saved = w.last('savePreparedInlineMessage').payload;
      assert.equal(saved.user_id, 660);
      assert.equal(saved.result.type, 'photo');
      assert.equal(saved.allow_group_chats, true);
      const pic = await app.inject({ method: 'GET', url: '/share/c/' + me.slug + '.jpg' });
      assert.equal(pic.statusCode, 200);
      assert.equal(pic.headers['content-type'], 'image/jpeg');
      assert.ok(pic.rawPayload.length > 30000);
      assert.equal((await app.inject({ method: 'GET', url: '/share/c/nobody1.jpg' })).statusCode, 404);
      assert.equal((await app.inject({ method: 'POST', url: '/api/share', headers: { authorization: s.tma(661) }, payload: {} })).statusCode, 401);
    } finally { await app.close(); }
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
    await w.tap(631, 'o:l:uz'); await w.tap(631, 'o:n');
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

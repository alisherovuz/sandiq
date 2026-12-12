import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, fakeJpeg, dataUrl } from './helpers.js';

const A = 1001, B = 1002, C = 1003;
let s, slugA;

test.before(async () => { s = await setup(); });
test.after(async () => { await s.close(); });

test('a Telegram user opens a chest', async () => {
  const r = await s.call('POST', '/api/me', { as: s.tma(A), body: { name: '  Nurbek ', region: 'samarqand', lang: 'uz' } });
  assert.equal(r.status, 200);
  assert.match(r.json.me.slug, /^[a-z2-9]{6}$/);
  assert.deepEqual({ name: r.json.me.name, region: r.json.me.region, skin: r.json.me.skin, count: r.json.me.count }, { name: 'Nurbek', region: 'samarqand', skin: 'qizil', count: 0 });
  assert.deepEqual(r.json.me.skins, ['qizil', 'rishton', 'adras', 'yongoq', 'qor'], 'every free skin, not the paid one');
  assert.equal(r.json.token, undefined, 'Telegram users need no web token');
  slugA = r.json.me.slug;
  const init = await s.call('GET', '/api/init', { as: s.tma(A) });
  assert.equal(init.json.me.slug, slugA);
  assert.equal(init.json.unlockAt, Date.parse('2027-01-01T00:00:00+05:00'));
});

test('a chest needs a real name and a real region', async () => {
  assert.equal((await s.call('POST', '/api/me', { as: s.tma(7001), body: { name: 'A', region: 'samarqand' } })).json.code, 'no_name');
  assert.equal((await s.call('POST', '/api/me', { as: s.tma(7001), body: { name: 'Ali', region: 'mars' } })).json.code, 'bad_region');
  assert.equal((await s.call('POST', '/api/me', { as: s.tma(7001), body: { name: 'Ali', region: 'buxoro', lang: 'de' } })).json.code, 'bad_lang');
});

test('a Telegram session we cannot verify is refused, never turned into a new visitor', async () => {
  const stale = await s.call('GET', '/api/init', { as: s.tma(A, {}, 2 * 86400) });
  assert.equal(stale.status, 401);
  assert.equal(stale.json.code, 'bad_auth');
  const forged = await s.call('POST', '/api/me', { as: 'tma user=%7B%22id%22%3A1001%7D&hash=' + 'a'.repeat(64), body: { name: 'Evil', region: 'buxoro' } });
  assert.equal(forged.status, 401);
});

test('a friend drops a letter; the owner sees the count but cannot read before 1 January', async () => {
  const seen = await s.call('GET', '/api/init?c=' + slugA, { as: s.tma(B) });
  assert.deepEqual(seen.json.chest, { slug: slugA, name: 'Nurbek', region: 'samarqand', skin: 'qizil', count: 0, mine: false });
  assert.equal(seen.json.me, null, 'the friend has no chest yet');

  const sent = await s.letter(slugA, s.tma(B));
  assert.deepEqual(sent.json, { ok: true, count: 1 });

  const locked = await s.call('GET', '/api/letters', { as: s.tma(A) });
  assert.equal(locked.status, 403);
  assert.equal(locked.json.code, 'locked');
  assert.equal(JSON.stringify(locked.json).includes('Chorvoq'), false, 'no letter text leaks');
  assert.equal((await s.call('GET', '/api/init', { as: s.tma(A) })).json.me.count, 1);
});

test('the owner hears about the first letter at once; the writer gets one nudge ten minutes later', async () => {
  await s.notifier.runDue();
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].chatId, A);
  assert.match(s.sent[0].text, /birinchi xat/);
  assert.equal(s.sent[0].extra.reply_markup.inline_keyboard[0][0].web_app.url, 'https://sandiq.test/');

  s.clock.t += 9 * 60e3;
  await s.notifier.runDue();
  assert.equal(s.sent.length, 1, 'nothing yet at nine minutes');
  s.clock.t += 2 * 60e3;
  await s.notifier.runDue();
  assert.equal(s.sent.length, 2);
  assert.equal(s.sent[1].chatId, B);
  assert.match(s.sent[1].text, /O'z sandig'ingizni oching/);
});

test('a friend can open a chest of her own, named after the link she came from', async () => {
  const r = await s.call('POST', '/api/me', { as: s.tma(B), body: { name: 'Madina', region: 'buxoro', lang: 'uz', ref: slugA } });
  assert.equal(r.status, 200);
  const ref = (await s.db.query('SELECT ref_user_id FROM users WHERE tg_id = $1', [B])).rows[0].ref_user_id;
  const a = (await s.db.query('SELECT id FROM users WHERE tg_id = $1', [A])).rows[0].id;
  assert.equal(ref, a);
});

test('chest skins: free ones change at once, the gold one must be bought first', async () => {
  assert.equal((await s.call('POST', '/api/me', { as: s.tma(A), body: { skin: 'adras' } })).json.me.skin, 'adras');
  const gold = await s.call('POST', '/api/me', { as: s.tma(A), body: { skin: 'zar' } });
  assert.equal(gold.status, 402);
  assert.equal(gold.json.code, 'locked_skin');
  await s.db.query("INSERT INTO purchases (user_id, item) SELECT id, 'skin:zar' FROM users WHERE tg_id = $1", [A]);
  const after = await s.call('POST', '/api/me', { as: s.tma(A), body: { skin: 'zar' } });
  assert.equal(after.json.me.skin, 'zar');
  assert.ok(after.json.me.skins.includes('zar'));
  assert.equal((await s.call('POST', '/api/me', { as: s.tma(A), body: { skin: 'plastic' } })).json.code, 'bad_skin');
});

test('limits: three letters per chest from one person, none to your own chest', async () => {
  assert.equal((await s.letter(slugA, s.tma(B), 'Ikkinchi xatim, yana bir gap qoldi.')).json.count, 2);
  assert.equal((await s.letter(slugA, s.tma(B), 'Uchinchi xatim, endi hammasi shu.')).json.count, 3);
  const fourth = await s.letter(slugA, s.tma(B), "To'rtinchi xat o'tmasligi kerak.");
  assert.equal(fourth.status, 429);
  assert.equal(fourth.json.code, 'limit');
  const own = await s.letter(slugA, s.tma(A));
  assert.equal(own.status, 409);
  assert.equal(own.json.code, 'own');
  assert.equal((await s.letter('nochest', s.tma(B))).status, 404);
});

test('abuse, links, short text and a missing name never reach a chest', async () => {
  const slugB = (await s.call('GET', '/api/init', { as: s.tma(B) })).json.me.slug;
  for (const [body, code] of [['ты сука, понял меня', 'blocked'], ['Zo`r kanal: https://t.me/spam kirib ko`r', 'link'], ['salom', 'short']]) {
    const r = await s.letter(slugB, s.tma(C), body);
    assert.equal(r.status, 422, body);
    assert.equal(r.json.code, code);
  }
  assert.equal((await s.letter(slugB, s.tma(C), 'Yaxshi xat, lekin imzosiz yuborildi.', '   ')).json.code, 'no_name');
  assert.equal((await s.call('GET', '/api/init', { as: s.tma(B) })).json.me.count, 0);
  const anon = await s.letter(slugB, undefined, 'Brauzerdan yozyapman, Telegramsiz ham ishlaydi.', 'Sardor');
  assert.deepEqual(anon.json, { ok: true, count: 1 }, 'a web visitor without an account can write');
});

test('pictures: a story card is stored for Telegram to fetch', async () => {
  const story = await s.call('POST', '/api/cards', { as: s.tma(A), body: { image: dataUrl(fakeJpeg(1080, 1920)), kind: 'story' } });
  assert.match(story.json.url, /^https:\/\/sandiq\.test\/media\/story\/[a-z0-9]{20}\.jpg$/);
  const served = await s.app.inject({ method: 'GET', url: new URL(story.json.url).pathname });
  assert.equal(served.statusCode, 200);
  assert.equal(served.headers['content-type'], 'image/jpeg');
  assert.equal(served.headers['x-content-type-options'], 'nosniff');
  assert.equal((await s.call('POST', '/api/cards', { as: s.tma(A), body: { image: dataUrl(fakeJpeg(800, 600)) } })).json.code, 'bad_image');
  assert.equal((await s.call('POST', '/api/cards', { body: { image: dataUrl(fakeJpeg(1080, 1920)) } })).status, 401, 'no account, no upload');

});

test('a web visitor without Telegram can open a chest and comes back with a token', async () => {
  const made = await s.call('POST', '/api/me', { body: { name: 'Aigerim', region: 'toshkent_sh', lang: 'ru' } });
  assert.equal(made.status, 200);
  assert.ok(made.json.token.length >= 40);
  const back = await s.call('GET', '/api/init', { as: 'web ' + made.json.token });
  assert.equal(back.json.me.name, 'Aigerim');
  assert.equal(back.json.me.lang, 'ru');
  const unknown = await s.call('POST', '/api/me', { as: 'web ' + 'x'.repeat(43), body: { name: 'Ghost', region: 'buxoro' } });
  assert.equal(unknown.status, 401);
  assert.equal((await s.call('GET', '/api/letters')).status, 401);
});

test('1 January: letters open, thanks reach the writer, hiding lowers every count', async () => {
  s.clock.t = s.config.unlockAt + 60e3;
  const late = await s.letter(slugA, s.tma(C), 'Kech qoldim, lekin baribir yozyapman.');
  assert.equal(late.status, 409);
  assert.equal(late.json.code, 'closed');

  const mine = await s.call('GET', '/api/letters', { as: s.tma(A) });
  assert.equal(mine.status, 200);
  assert.equal(mine.json.letters.length, 3);
  assert.deepEqual(Object.keys(mine.json.letters[0]).sort(), ['at', 'body', 'fromName', 'id', 'prompt', 'seal', 'thanked']);
  assert.equal(mine.json.letters[0].fromName, 'Madina');

  const table = (await s.call('GET', '/api/regions')).json;
  assert.equal(table.sample, false);
  assert.equal(table.rows.length, 14);
  assert.deepEqual(table.rows[0], { id: 'samarqand', count: 3 });

  const before = s.sent.length;
  await s.call('POST', '/api/letters/' + mine.json.letters[0].id + '/thank', { as: s.tma(A) });
  await s.call('POST', '/api/letters/' + mine.json.letters[0].id + '/thank', { as: s.tma(A) });
  await s.notifier.runDue();
  const thanks = s.sent.slice(before).filter((m) => m.chatId === B && /rahmat aytdi/.test(m.text));
  assert.equal(thanks.length, 1, 'thanked twice, told once');
  assert.equal(thanks[0].text, 'Nurbek xatingiz uchun rahmat aytdi.');

  assert.deepEqual((await s.call('POST', '/api/letters/' + mine.json.letters[1].id + '/hide', { as: s.tma(A) })).json, { count: 2 });
  assert.deepEqual((await s.call('POST', '/api/letters/' + mine.json.letters[1].id + '/hide', { as: s.tma(A) })).json, { count: 2 }, 'hiding twice changes nothing');
  assert.equal((await s.call('GET', '/api/letters', { as: s.tma(A) })).json.letters.length, 2);
  assert.deepEqual((await s.call('GET', '/api/regions')).json.rows.find((r) => r.id === 'samarqand'), { id: 'samarqand', count: 2 });
  assert.equal((await s.call('POST', '/api/letters/' + mine.json.letters[2].id + '/hide', { as: s.tma(B) })).status, 404, 'only the owner can hide');
});

test('moving to another region moves the letters in the table; deleting an account removes them', async () => {
  await s.call('POST', '/api/me', { as: s.tma(A), body: { region: 'xorazm' } });
  let rows = (await s.call('GET', '/api/regions')).json.rows;
  assert.equal(rows.find((r) => r.id === 'xorazm').count, 2);
  assert.equal(rows.find((r) => r.id === 'samarqand').count, 0);
  assert.deepEqual((await s.call('DELETE', '/api/me', { as: s.tma(A) })).json, { ok: true });
  rows = (await s.call('GET', '/api/regions')).json.rows;
  assert.equal(rows.find((r) => r.id === 'xorazm').count, 0);
  assert.equal((await s.call('GET', '/api/init', { as: s.tma(A) })).json.me, null);
  assert.equal((await s.db.query('SELECT count(*)::int AS n FROM letters l JOIN users u ON u.id = l.chest_user_id WHERE u.tg_id = $1', [A])).rows[0].n, 0);
  assert.equal((await s.call('GET', '/api/chest/' + slugA)).status, 404);
});

test('the mini app is served with its settings, a base address and a strict content policy', async () => {
  const home = await s.app.inject({ method: 'GET', url: '/' });
  assert.equal(home.statusCode, 200);
  assert.match(home.headers['content-type'], /text\/html/);
  assert.match(home.headers['content-security-policy'], /script-src 'self' https:\/\/telegram\.org;/);
  assert.ok(home.body.includes('<base href="/">'));
  assert.ok(home.body.includes('<script src="/config.js"></script>'));
  assert.equal(home.body.includes('SANDIQ_CONFIG-->'), false);
  for (const url of ['/c/abc234', '/t/abcdefghjk', '/index.html']) assert.equal((await s.app.inject({ method: 'GET', url })).body, home.body, url);
  const cfg = await s.app.inject({ method: 'GET', url: '/config.js' });
  assert.match(cfg.body, /^window\.SANDIQ_CONFIG=\{"apiBase":"\/","webBase":"https:\/\/sandiq\.test","botUsername":"sandiq_app","demo":false,"linkMode":"startapp"/);
  for (const url of ['/js/app.js', '/styles.css', '/fonts/onest-latin-wght-normal.woff2', '/img/qorbobo.jpg']) assert.equal((await s.app.inject({ method: 'GET', url })).statusCode, 200, url);
  for (const url of ['/../server/package.json', '/%2e%2e/server/package.json', '/..%2fserver%2fpackage.json', '/js/..%2f..%2fserver/src/index.js', '/media/..%2f..%2f..%2fserver%2f.env.example', '/media/story/..%2f..%2f..%2fpackage.json', '//etc/passwd', '/js/%2e%2e/%2e%2e/server/package.json']) {
    const res = await s.app.inject({ method: 'GET', url });
    assert.ok(res.statusCode === 404 || res.statusCode === 400 || res.statusCode === 403, url + ' -> ' + res.statusCode);
    assert.equal(res.body.includes('sandiq-server'), false, url);
    assert.equal(res.body.includes('BOT_TOKEN'), false, url);
  }
  assert.deepEqual((await s.call('GET', '/healthz')).json, { ok: true });
  const junk = await s.app.inject({ method: 'POST', url: '/api/me', headers: { authorization: s.tma(C), 'content-type': 'application/json' }, payload: '{not json' });
  assert.equal(junk.statusCode, 400);
  assert.deepEqual(junk.json(), { code: 'bad_request' });
  assert.deepEqual((await s.call('GET', '/api/nothing-here')).json, { code: 'not_found' });
});

test('payment service webhook: signed, exact amount, counted once', async () => {
  const crypto = await import('node:crypto');
  const u = (await s.db.query('SELECT * FROM users WHERE tg_id = $1', [C])).rows[0] || (await s.db.query("INSERT INTO users (tg_id, lang) VALUES ($1, 'uz') RETURNING *", [C])).rows[0];
  const { order } = await s.shop.create(u, 'video:sovga', 'Soliha');
  const send = (body, secret = 'whsec') => {
    const raw = JSON.stringify(body);
    return s.app.inject({ method: 'POST', url: '/pay/webhook', headers: { 'content-type': 'application/json', 'x-signature': crypto.createHmac('sha256', secret).update(raw).digest('hex') }, payload: raw });
  };
  assert.equal((await send({ order: order.code, amount: 14900, status: 'paid' }, 'wrong')).statusCode, 401);
  assert.equal((await send({ order: order.code, amount: 100, status: 'paid' })).json().code, 'amount');
  assert.deepEqual((await send({ order: order.code, amount: 14900, status: 'paid' })).json(), { ok: true, already: false });
  assert.deepEqual((await send({ order: order.code, amount: 14900, status: 'paid' })).json(), { ok: true, already: true });
  assert.deepEqual(s.fulfilled.at(-1), { user: u.id, item: 'video:sovga', detail: 'Soliha', payload: {} });
  assert.equal((await s.db.query('SELECT count(*)::int AS n FROM purchases WHERE user_id = $1 AND item = $2 AND detail = $3', [u.id, 'video:sovga', 'Soliha'])).rows[0].n, 1);
});

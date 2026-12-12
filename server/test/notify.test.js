import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

const at = (iso) => Date.parse(iso);

test('letters after the first one wait for the 13:00 and 20:00 batches', async () => {
  const s = await setup();
  try {
    s.clock.t = at('2026-12-20T09:00:00+05:00');
    const slug = await s.chest(1, 'Nurbek');
    for (const id of [11, 12, 13]) assert.equal((await s.letter(slug, s.tma(id))).status, 200);
    await s.notifier.runDue();
    await s.notifier.runSchedule();
    const toOwner = () => s.sent.filter((m) => m.chatId === 1);
    assert.equal(toOwner().length, 1, 'only the first letter is announced right away');

    s.clock.t = at('2026-12-20T13:04:00+05:00');
    await s.notifier.runSchedule();
    await s.notifier.runSchedule();
    await s.notifier.runDue();
    assert.equal(toOwner().length, 2, 'one batch message, even though the schedule ran twice');
    assert.match(toOwner()[1].text, /yana 2 ta xat tushdi\. Jami: 3 ta/);

    s.clock.t = at('2026-12-20T20:10:00+05:00');
    await s.notifier.runSchedule();
    await s.notifier.runDue();
    assert.equal(toOwner().length, 2, 'no new letters, no evening message');

    await s.letter(slug, s.tma(14));
    s.clock.t = at('2026-12-21T13:00:30+05:00');
    await s.notifier.runSchedule();
    await s.notifier.runDue();
    assert.match(toOwner()[2].text, /yana 1 ta xat tushdi\. Jami: 4 ta/);
  } finally { await s.close(); }
});

test('someone who opens a chest in time never gets the "open your own chest" nudge', async () => {
  const s = await setup();
  try {
    const slug = await s.chest(1);
    await s.letter(slug, s.tma(2));
    await s.chest(2, 'Madina', 'buxoro', slug);
    s.clock.t += 11 * 60e3;
    await s.notifier.runDue();
    assert.equal(s.sent.filter((m) => m.chatId === 2).length, 0);
    assert.equal((await s.db.query("SELECT status FROM notif_jobs WHERE kind = 'own_reminder'")).rows[0].status, 'skipped');
  } finally { await s.close(); }
});

test('a person who blocked the bot is not written to again; a flood limit puts messages back in line', async () => {
  const s = await setup();
  try {
    const slug1 = await s.chest(1);
    const slug2 = await s.chest(2);
    await s.letter(slug1, s.tma(31));
    await s.letter(slug2, s.tma(32));
    s.tg.fail = (chatId) => (chatId === 1
      ? Object.assign(new Error('Forbidden: bot was blocked by the user'), { error_code: 403 })
      : Object.assign(new Error('Too Many Requests'), { error_code: 429, parameters: { retry_after: 7 } }));
    await s.notifier.runDue();
    assert.equal(s.sent.length, 0);
    const u1 = (await s.db.query('SELECT can_write FROM users WHERE tg_id = 1')).rows[0];
    assert.equal(u1.can_write, false);
    const jobs = (await s.db.query("SELECT u.tg_id, j.status, j.run_at FROM notif_jobs j JOIN users u ON u.id = j.user_id WHERE j.kind = 'first_letter' ORDER BY u.tg_id")).rows;
    assert.equal(jobs[0].status, 'skipped');
    assert.equal(jobs[1].status, 'due');
    assert.equal(new Date(jobs[1].run_at).getTime(), s.clock.t + 7000);

    s.tg.fail = null;
    await s.notifier.runDue();
    assert.equal(s.sent.length, 0, 'still waiting out the flood limit');
    s.clock.t += 8000;
    await s.notifier.runDue();
    assert.deepEqual(s.sent.map((m) => m.chatId), [2]);
  } finally { await s.close(); }
});

test('"three hours left" and "your chest is open" go out once, only to chests with letters', async () => {
  const s = await setup();
  try {
    const full = await s.chest(1);
    await s.chest(2, 'Empty');
    await s.letter(full, s.tma(41));
    s.clock.t += 11 * 60e3; /* let the first-letter message and the writer's nudge go out first */
    await s.notifier.runDue();
    assert.deepEqual(s.sent.map((m) => m.chatId).sort(), [1, 41]);
    s.sent.length = 0;

    s.clock.t = s.config.unlockAt - 3 * 3600e3 + 5000;
    await s.notifier.runSchedule();
    await s.notifier.runSchedule();
    await s.notifier.runDue();
    assert.deepEqual(s.sent.map((m) => m.chatId), [1]);
    assert.equal(s.sent[0].text, 'Sandiq 3 soatdan keyin ochiladi. Sizni 1 ta xat kutyapti.');

    s.clock.t = s.config.unlockAt + 1000;
    await s.notifier.runSchedule();
    await s.notifier.runSchedule();
    await s.notifier.runDue();
    assert.equal(s.sent.length, 2);
    assert.match(s.sent[1].text, /^Yangi yil muborak! Sandig'ingiz ochildi/);
    assert.equal(s.sent[1].extra.reply_markup.inline_keyboard[0][0].text, "📬 Xatlarni o'qish");
  } finally { await s.close(); }
});

test('a restart puts half-sent messages back; the paid broadcast switch is passed to Telegram', async () => {
  const s = await setup({ paidBroadcast: true });
  try {
    const slug = await s.chest(1);
    await s.letter(slug, s.tma(51));
    await s.db.query("UPDATE notif_jobs SET status = 'sending'");
    await s.notifier.runDue();
    assert.equal(s.sent.length, 0);
    await s.notifier.recover();
    await s.notifier.runDue();
    assert.equal(s.sent.length, 1);
    assert.equal(s.sent[0].extra.allow_paid_broadcast, true);
  } finally { await s.close(); }
});

test('the optional second check hides what the model flags and keeps every count right', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url, model: body.model, key: init.headers['x-api-key'] });
    const hide = body.messages[0].content.includes('yomon niyat');
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: hide ? 'HIDE' : 'KEEP' }] }) };
  };
  const s = await setup({ moderationLlm: true, anthropicKey: 'sk-test', fetchImpl });
  try {
    const slug = await s.chest(1);
    await s.letter(slug, s.tma(61), 'Bu oddiy samimiy xat, hech narsa emas.');
    await s.letter(slug, s.tma(62), 'Bu xatda yomon niyat bor deb faraz qilamiz.');
    assert.deepEqual(await s.notifier.runModeration(), { checked: 2, hidden: 1 });
    assert.deepEqual(await s.notifier.runModeration(), { checked: 0, hidden: 0 }, 'each letter is checked once');
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[0], { url: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-5-5', key: 'sk-test' });
    assert.equal((await s.call('GET', '/api/init', { as: s.tma(1) })).json.me.count, 1);
    assert.equal((await s.call('GET', '/api/regions')).json.rows[0].count, 1);
    const flagged = (await s.db.query('SELECT hidden, flagged FROM letters ORDER BY id')).rows;
    assert.deepEqual(flagged, [{ hidden: false, flagged: false }, { hidden: true, flagged: true }]);
  } finally { await s.close(); }
});

test('with the second check switched off nothing is sent anywhere', async () => {
  const s = await setup({ fetchImpl: async () => { throw new Error('must not be called'); } });
  try {
    const slug = await s.chest(1);
    await s.letter(slug, s.tma(71));
    assert.deepEqual(await s.notifier.runModeration(), { checked: 0, hidden: 0 });
  } finally { await s.close(); }
});

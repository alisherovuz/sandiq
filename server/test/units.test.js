import test from 'node:test';
import assert from 'node:assert/strict';
import { checkInitData, signInitData, randomId, sha256 } from '../src/auth.js';
import { moderate, cleanText, cleanName, llmFlags } from '../src/moderation.js';
import { jpegSize, decodeJpeg } from '../src/media.js';
import { batchSlot } from '../src/notify.js';
import { say, pickLang } from '../src/texts.js';
import { letterText, greeting } from '../src/texts.js';
import { musicWav } from '../src/music.js';
import { PRODUCTS } from '../src/config.js';
import { fakeJpeg, dataUrl } from './helpers.js';

const TOKEN = '999:SECRET_token_for_tests_only_xxxxxxxxxxx';
const NOW = Date.parse('2026-12-20T10:00:00Z');

test('Telegram launch data: a correct signature is accepted', () => {
  const init = signInitData({ auth_date: String(NOW / 1000), user: { id: 42, first_name: 'Ali' }, start_param: 'c_abc123' }, TOKEN);
  const out = checkInitData(init, TOKEN, 86400, NOW);
  assert.equal(out.user.id, 42);
  assert.equal(out.startParam, 'c_abc123');
});

test('Telegram launch data: tampering, a wrong bot token and old data are refused', () => {
  const init = signInitData({ auth_date: String(NOW / 1000), user: { id: 42, first_name: 'Ali' } }, TOKEN);
  assert.equal(checkInitData(init.replace('%22id%22%3A42', '%22id%22%3A43'), TOKEN, 86400, NOW), null, 'changed user id');
  assert.equal(checkInitData(init, TOKEN + 'x', 86400, NOW), null, 'other token');
  assert.equal(checkInitData(init, TOKEN, 86400, NOW + 2 * 86400e3), null, 'two days old');
  assert.equal(checkInitData('', TOKEN, 86400, NOW), null);
  assert.equal(checkInitData('hash=zz&user=%7B%7D', TOKEN, 86400, NOW), null);
  assert.equal(checkInitData(init.replace(/hash=[0-9a-f]+/, 'hash=' + '0'.repeat(64)), TOKEN, 86400, NOW), null, 'forged hash');
});

test('ids and hashes', () => {
  assert.match(randomId(6), /^[a-z2-9]{6}$/);
  assert.notEqual(randomId(12), randomId(12));
  assert.equal(sha256('a').length, 64);
});

test('letters: ordinary warm text passes in three languages', () => {
  for (const s of [
    "Yozda Chorvoqqa borganimizni eslaysanmi? O'sha kun eng yaxshi kun edi.",
    'Спасибо за хлеба и соль, ребята! Требования к себе не снижай.',
    'I hope 2027 brings you the classic Scunthorpe win you deserve.',
    "Seni ko'taraman, sen esa meni. Do'stim, omad!",
    'Сдал экзамен, спасибо что был рядом. Потребление кофе снизим в новом году.',
  ]) assert.equal(moderate(s), 'ok', s);
});

test('letters: abuse, threats, links and near-empty text are refused', () => {
  assert.equal(moderate('salom'), 'short');
  assert.equal(moderate('        '), 'short');
  assert.equal(moderate('ты просто сука и всё такое'), 'blocked');
  assert.equal(moderate('fuuuuck you my friend'), 'blocked');
  assert.equal(moderate("seni o'ldiraman deb qo'ydim"), 'blocked');
  assert.equal(moderate('sen jalabsan, bilib qo`y'), 'blocked');
  assert.equal(moderate('Заходи на мой канал https://t.me/reklama'), 'link');
  assert.equal(moderate('pul ishlash uchun @super_kanal ga yoziling'), 'link');
  assert.equal(moderate('eng zo`r sayt bu example.com kirib ko`r'), 'link');
});

test('text cleaning keeps line breaks, drops hidden characters and respects the limit', () => {
  assert.equal(cleanText('  a​\u0000b   c \n\n\n\n d  ', 100), 'ab c\n\nd');
  assert.equal(cleanText('x'.repeat(700), 600).length, 600);
  assert.equal(cleanName(' <b>Madina</b>\n ', 40), 'bMadina/b');
  assert.equal(cleanName(undefined, 40), '');
});

test('second-pass check: reads the model answer, and any failure means "keep"', async () => {
  const reply = (text, ok = true) => async () => ({ ok, json: async () => ({ content: [{ type: 'text', text }] }) });
  assert.equal(await llmFlags('x', { apiKey: 'k', model: 'm', fetchImpl: reply('HIDE') }), true);
  assert.equal(await llmFlags('x', { apiKey: 'k', model: 'm', fetchImpl: reply('KEEP') }), false);
  assert.equal(await llmFlags('x', { apiKey: 'k', model: 'm', fetchImpl: reply('HIDE', false) }), false);
  assert.equal(await llmFlags('x', { apiKey: 'k', model: 'm', fetchImpl: async () => { throw new Error('down'); } }), false);
});

test('pictures: only a JPEG of the exact size is accepted', () => {
  const ok = fakeJpeg(1080, 1920);
  assert.deepEqual(jpegSize(ok), { width: 1080, height: 1920 });
  assert.ok(decodeJpeg(dataUrl(ok), { maxBytes: 1e6, width: 1080, height: 1920 }));
  assert.equal(decodeJpeg(dataUrl(ok), { maxBytes: 1e6, width: 1080, height: 1350 }), null, 'wrong size');
  assert.equal(decodeJpeg(dataUrl(ok, 'image/png'), { maxBytes: 1e6, width: 1080, height: 1920 }), null, 'wrong type');
  assert.equal(decodeJpeg(dataUrl(Buffer.from('<svg onload=alert(1)>'.repeat(20))), { maxBytes: 1e6, width: 1080, height: 1920 }), null, 'not a jpeg');
  assert.equal(decodeJpeg(dataUrl(fakeJpeg(1080, 1920, 5000)), { maxBytes: 1000, width: 1080, height: 1920 }), null, 'too big');
  assert.equal(decodeJpeg('data:image/jpeg;base64,@@@@', { maxBytes: 1e6, width: 1, height: 1 }), null);
  assert.equal(jpegSize(Buffer.from([1, 2, 3, 4])), null);
});

test('time rules: batches at 13:00 and 20:00 Tashkent', () => {
  assert.equal(batchSlot(Date.parse('2026-12-20T13:05:00+05:00')), '2026-12-20-13');
  assert.equal(batchSlot(Date.parse('2026-12-20T20:29:00+05:00')), '2026-12-20-20');
  assert.equal(batchSlot(Date.parse('2026-12-20T13:31:00+05:00')), null);
  assert.equal(batchSlot(Date.parse('2026-12-20T08:00:00+05:00')), null);
});

test('bot texts: every language answers, Russian counts letters correctly', () => {
  assert.match(say('uz', 'batch', { n: 3, total: 7 }), /yana 3 ta xat/);
  assert.match(say('ru', 'batch', { n: 1, total: 7 }), /1 письмо/);
  assert.match(say('ru', 'batch', { n: 3, total: 7 }), /3 письма/);
  assert.match(say('ru', 'batch', { n: 11, total: 20 }), /11 писем/);
  assert.match(say('en', 'opened', { total: 1 }), /1 letter is/);
  assert.equal(say('xx', 'btn.chest'), "🎁 Xatlar sandig'im", 'unknown language falls back to Uzbek');
  assert.equal(pickLang('ru-RU'), 'ru');
  assert.equal(pickLang('en'), 'uz');
  assert.equal(pickLang(undefined), 'uz');
});

test('prices come from the drawings and are all in so\'m', () => {
  assert.deepEqual(PRODUCTS, { 'skin:zar': 9900, 'design:rishton': 4900, 'design:oltin': 4900, 'design:anor': 4900, 'video:guvohnoma': 9900, 'video:sovga': 14900, 'video:xat': 19900 });
});

test('letter bank: every relation and tone has text in every language; "another one" changes it', () => {
  for (const lang of ['uz', 'ru', 'en']) for (const rel of ['ona', 'ota', 'dost', 'sevgili', 'ustoz', 'hamkasb']) for (const tone of ['warm', 'respect', 'fun']) {
    const a = letterText(lang, rel, tone, 0).text;
    assert.ok(a.length > 40 && a.length <= 260, lang + rel + tone + ' length ' + a.length);
    assert.equal(/[şçöğ]/.test(a), false, 'plain apostrophes only');
  }
  assert.notEqual(letterText('uz', 'dost', 'fun', 0).text, letterText('uz', 'dost', 'fun', 1).text);
  assert.equal(greeting('uz', 'dost', 'Madina'), 'Aziz Madina,');
  assert.equal(greeting('uz', 'ona', ''), 'Aziz onajonim,');
});

test('music box: a real WAV of the asked length', () => {
  const wav = musicWav(2);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.length, 44 + 2 * 44100 * 2);
});

test('lip sync: letters become mouth shapes, pauses close the mouth, any time finds its shape', async () => {
  const C = (await import('node:module')).createRequire(import.meta.url)('../../web/js/character.js');
  assert.deepEqual(['a', 'o', "o'", 'u', 'e', 'i', 'm', 'b', 'f', 'v', 'l', 'n', 'k', 'а', 'о', 'у', 'м'].map((c) => C.letterShape(c)), ['a', 'o', 'o', 'u', 'e', 'i', 'm', 'm', 'f', 'f', 'l', 'l', 'i', 'a', 'o', 'u', 'm']);
  const al = { characters: [...'Ma ma'], character_start_times_seconds: [0, 0.1, 0.2, 0.5, 0.6], character_end_times_seconds: [0.1, 0.2, 0.5, 0.6, 0.7] };
  const vis = C.visemesFromAlignment(al, 1);
  assert.deepEqual(vis, [[1, 'm'], [1.1, 'a'], [1.2, 'rest'], [1.5, 'm'], [1.6, 'a'], [1.75, 'rest']]);
  assert.equal(C.shapeAt(vis, 0.5), 'rest');
  assert.equal(C.shapeAt(vis, 1.15), 'a');
  assert.equal(C.shapeAt(vis, 1.3), 'rest');
  assert.equal(C.shapeAt(vis, 9), 'rest');
  assert.deepEqual(C.ORDER, ['toshkent', 'otkritka', 'bolajon', 'olov', 'kumush', 'ayaz']);
});

test('the six looks all draw, at any moment, in every pose', async () => {
  const { setupRender } = await import('../src/render.js');
  await setupRender();
  const { createCanvas } = await import('@napi-rs/canvas');
  const C = (await import('node:module')).createRequire(import.meta.url)('../../web/js/character.js');
  const c = createCanvas(720, 1280), ctx = c.getContext('2d');
  for (const look of C.ORDER) for (const pose of [{}, { t: 3, arm: 1, wave: 2, shape: 'o', open: 1, blink: 1, smile: 1, zoom: 1.1, tilt: -1, sway: 1, glow: 1 }]) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    C.draw(ctx, look, pose);
    const px = ctx.getImageData(360, 600, 1, 1).data;
    assert.ok(px[3] === 255, look + ' painted the face');
  }
});

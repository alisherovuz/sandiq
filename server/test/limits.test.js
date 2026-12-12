import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

test('request limits count Telegram users per person and leave the mini app files alone', async () => {
  const s = await setup();
  try {
    let last;
    for (let i = 0; i < 181; i++) last = await s.call('GET', '/api/init', { as: s.tma(9001) });
    assert.equal(last.status, 429);
    assert.deepEqual(last.json, { code: 'rate' });
    assert.equal((await s.call('GET', '/api/init', { as: s.tma(9002) })).status, 200, 'a second person on the same address is not affected');
    assert.equal((await s.call('GET', '/api/init')).status, 200, 'visitors without an account have their own, larger allowance');
    for (let i = 0; i < 50; i++) last = await s.app.inject({ method: 'GET', url: '/styles.css', headers: { authorization: s.tma(9001) } });
    assert.equal(last.statusCode, 200, 'files are never limited');
  } finally { await s.close(); }
});

test('nobody can open chests in bulk: sixty changes an hour per person', async () => {
  const s = await setup();
  try {
    let last;
    for (let i = 0; i < 61; i++) last = await s.call('POST', '/api/me', { as: s.tma(9100), body: { name: 'Ali', region: 'buxoro', lang: 'uz' } });
    assert.equal(last.status, 429);
  } finally { await s.close(); }
});

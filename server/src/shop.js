/* Orders in so'm. A person pays by card transfer and sends the receipt; an admin taps "approve";
   or a payment service calls our webhook. Either way, fulfil() hands over what was bought. */
import crypto from 'node:crypto';
import { PRODUCTS, LIMITS } from './config.js';
import { say, ADMIN } from './texts.js';
import { randomId } from './auth.js';

export function createShop({ db, tg, config, fulfil, log = console }) {
  const titleOf = (lang, item) => (say(lang, 'pay.title') || {})[item] || item;
  const kindOf = (item) => item.split(':')[0];
  const cardPretty = () => config.cardNumber.replace(/(\d{4})(?=\d)/g, '$1 ');

  async function create(u, item, detail = '', payload = {}) {
    const amount = PRODUCTS[item];
    if (!amount) throw new Error('unknown item ' + item);
    const open = (await db.query("SELECT count(*)::int AS n FROM orders WHERE user_id = $1 AND status IN ('new', 'review') AND created_at > $2", [u.id, new Date(config.now() - 86400e3)])).rows[0].n;
    if (open >= LIMITS.openOrders) return { tooMany: true };
    const code = 'S' + randomId(6).toUpperCase();
    const r = await db.query(
      'INSERT INTO orders (code, user_id, tg_id, item, detail, payload, amount, created_at) VALUES ($1, $2, $3, $4, $5, $6::text::jsonb, $7, $8) RETURNING *',
      [code, u.id, u.tg_id, item, detail, JSON.stringify(payload), amount, new Date(config.now())]);
    return { order: r.rows[0] };
  }

  /* The message that asks for money, with buttons. */
  function offer(lang, order) {
    const title = titleOf(lang, order.item);
    const rows = [];
    if (config.payLink) rows.push([{ text: say(lang, 'pay.link'), url: config.payLink.replace('{order}', order.code).replace('{amount}', String(order.amount)), style: 'success' }]);
    rows.push([{ text: say(lang, 'btn.cancel'), callback_data: 'pay:x:' + order.id }]);
    if (!config.cardNumber && !config.payLink) return { text: say(lang, 'pay.cardMissing', { title, amount: order.amount }), extra: { reply_markup: { inline_keyboard: [[{ text: say(lang, 'btn.menu'), callback_data: 'm:menu' }]] } } };
    const text = config.cardNumber
      ? say(lang, 'pay.card', { title, detail: order.detail, amount: order.amount, card: cardPretty(), holder: config.cardHolder, code: order.code, after: (say(lang, 'pay.after') || {})[kindOf(order.item)] || '' })
      : say(lang, 'pay.cardMissing', { title, amount: order.amount }).split('\n\n')[0];
    return { text, extra: { reply_markup: { inline_keyboard: rows } } };
  }

  /* A photo arrived from someone with an unpaid order: treat it as the receipt. */
  async function receipt(u, fileId, kind) {
    const order = (await db.query("SELECT * FROM orders WHERE user_id = $1 AND status = 'new' ORDER BY id DESC LIMIT 1", [u.id])).rows[0];
    if (!order) return null;
    await db.query("UPDATE orders SET status = 'review', receipt = $2, method = 'card' WHERE id = $1", [order.id, fileId]);
    if (config.adminChatId) {
      const caption = ADMIN.order({ code: order.code, title: titleOf('uz', order.item), detail: order.detail, amount: order.amount, user: (u.name || '') + (u.tg_id ? ` · tg ${u.tg_id}` : '') });
      const extra = { caption, reply_markup: { inline_keyboard: [[{ text: ADMIN.ok, callback_data: 'adm:ok:' + order.id, style: 'success' }, { text: ADMIN.no, callback_data: 'adm:no:' + order.id, style: 'danger' }]] } };
      try {
        const m = kind === 'document' ? await tg.sendDocument(config.adminChatId, fileId, extra) : await tg.sendPhoto(config.adminChatId, fileId, extra);
        if (m) await db.query('UPDATE orders SET admin_msg = $2::text::jsonb WHERE id = $1', [order.id, JSON.stringify({ chat: config.adminChatId, id: m.message_id })]);
      } catch (e) { log.error('could not reach the admin chat', e.message); }
    }
    return order;
  }

  /* Approve or reject. Only the first decision counts, even if two admins tap at once. */
  async function decide(orderId, ok, by, method) {
    const order = (await db.query(
      `UPDATE orders SET status = $2, decided_by = $3, paid_at = CASE WHEN $2 = 'paid' THEN $4::timestamptz ELSE NULL END, method = COALESCE($5, method)
       WHERE id = $1 AND status IN ('new', 'review') RETURNING *`,
      [orderId, ok ? 'paid' : 'rejected', by || null, new Date(config.now()), method || null])).rows[0];
    if (!order) return null;
    const u = order.user_id ? (await db.query('SELECT * FROM users WHERE id = $1', [order.user_id])).rows[0] : null;
    const lang = u ? u.lang : 'uz';
    if (ok) {
      if (u) await db.query('INSERT INTO purchases (user_id, item, detail, order_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [u.id, order.item, order.item.startsWith('video:') ? order.detail : '', order.id]);
      if (order.tg_id) await tg.sendMessage(order.tg_id, say(lang, 'pay.ok', { title: titleOf(lang, order.item) })).catch(() => {});
      if (u) await fulfil(u, order).catch((e) => log.error('fulfil failed', order.code, e.message));
    } else if (order.tg_id) {
      await tg.sendMessage(order.tg_id, say(lang, 'pay.no', { title: titleOf(lang, order.item), handle: config.supportHandle })).catch(() => {});
    }
    return order;
  }

  async function cancel(u, orderId) {
    const r = await db.query("UPDATE orders SET status = 'cancelled' WHERE id = $1 AND user_id = $2 AND status = 'new' RETURNING id", [orderId, u.id]);
    return !!r.rows[0];
  }

  /* Payment service webhook: body { order: code, amount, status }, header x-signature = HMAC-SHA256(body, secret) in hex. */
  function checkSignature(raw, sig) {
    if (!config.payWebhookSecret || !sig) return false;
    const want = crypto.createHmac('sha256', config.payWebhookSecret).update(raw).digest('hex');
    return want.length === String(sig).length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(String(sig)));
  }
  async function webhook(body) {
    const order = (await db.query('SELECT * FROM orders WHERE code = $1', [String(body.order || '')])).rows[0];
    if (!order) return { ok: false, code: 'not_found' };
    if (body.status !== 'paid') return { ok: true, ignored: true };
    if (Number(body.amount) !== order.amount) return { ok: false, code: 'amount' };
    const done = await decide(order.id, true, null, 'service');
    return { ok: true, already: !done };
  }

  return { create, offer, receipt, decide, cancel, checkSignature, webhook, titleOf };
}

/* Messages the bot sends on its own: new letters, the reminder to open a chest, the countdown and the opening.
   Jobs sit in notif_jobs; a worker takes a few each second so we stay under Telegram's sending limit. */
import { say } from './texts.js';
import { randomId } from './auth.js';
import { hideLetter } from './core.js';
import { llmFlags } from './moderation.js';

const TASHKENT = 5 * 3600e3;

/* Letters are announced in two daily batches, 13:00 and 20:00 Tashkent time. */
export function batchSlot(ms) {
  const local = new Date(ms + TASHKENT);
  const h = local.getUTCHours();
  if ((h === 13 || h === 20) && local.getUTCMinutes() < 30) return local.toISOString().slice(0, 10) + '-' + h;
  return null;
}

export function createNotifier({ db, tg, config, log = console }) {
  const appUrl = () => (config.webUrl ? config.webUrl + '/' : '');
  const button = (text) => (appUrl() ? { reply_markup: { inline_keyboard: [[{ text, web_app: { url: appUrl() } }]] } } : {});

  async function enqueue(q, userId, kind, { payload = {}, runAt = null, dedupe = null } = {}) {
    await q.query(
      'INSERT INTO notif_jobs (user_id, kind, payload, dedupe, run_at) VALUES ($1, $2, $3::text::jsonb, $4, $5) ON CONFLICT (user_id, kind, dedupe) DO NOTHING',
      [userId, kind, JSON.stringify(payload), dedupe || randomId(12), new Date(runAt ?? config.now())]
    );
  }

  function compose(job, u) {
    const L = u.lang;
    const p = job.payload || {};
    switch (job.kind) {
      case 'first_letter': return { text: say(L, 'first_letter'), extra: button(say(L, 'btn.chest')) };
      case 'batch': return p.n > 0 ? { text: say(L, 'batch', { n: p.n, total: u.letters_count }), extra: button(say(L, 'btn.chest')) } : null;
      case 'own_reminder': return u.slug ? null : { text: say(L, 'own_reminder'), extra: button(say(L, 'own_reminder.btn')) };
      case 'three_hours': return u.letters_count > 0 ? { text: say(L, 'three_hours', { total: u.letters_count }), extra: button(say(L, 'btn.chest')) } : null;
      case 'opened': return u.letters_count > 0 ? { text: say(L, 'opened', { total: u.letters_count }), extra: button(say(L, 'btn.read')) } : null;
      case 'thanks': return p.name ? { text: say(L, 'thanks', { name: p.name }) } : null;
      default: return null;
    }
  }

  const finish = (id, status) => db.query('UPDATE notif_jobs SET status = $2, sent_at = $3 WHERE id = $1', [id, status, new Date(config.now())]);
  const retry = (id, seconds) => db.query("UPDATE notif_jobs SET status = 'due', run_at = $2 WHERE id = $1", [id, new Date(config.now() + seconds * 1000)]);

  /* Send up to `limit` due messages. Called once a second. */
  async function runDue(limit = config.sendPerSecond) {
    const picked = await db.query(
      `UPDATE notif_jobs SET status = 'sending', tries = tries + 1
       WHERE id IN (SELECT id FROM notif_jobs WHERE status = 'due' AND run_at <= $1 ORDER BY run_at, id LIMIT $2 FOR UPDATE SKIP LOCKED)
       RETURNING id, user_id, kind, payload, tries`,
      [new Date(config.now()), limit]
    );
    let sent = 0;
    let floodWait = 0;
    await Promise.all(picked.rows.map(async (job) => {
      const u = (await db.query('SELECT id, tg_id, lang, slug, letters_count, can_write FROM users WHERE id = $1', [job.user_id])).rows[0];
      const msg = u && u.tg_id && u.can_write ? compose(job, u) : null;
      if (!msg) { await finish(job.id, 'skipped'); return; }
      if (floodWait) { await retry(job.id, floodWait); return; }
      try {
        await tg.sendMessage(u.tg_id, msg.text, Object.assign({}, msg.extra, config.paidBroadcast ? { allow_paid_broadcast: true } : {}));
        await finish(job.id, 'sent');
        sent += 1;
      } catch (e) {
        const code = e && (e.error_code || (e.payload && e.payload.error_code));
        if (code === 403) {
          await db.query('UPDATE users SET can_write = FALSE WHERE id = $1', [u.id]);
          await finish(job.id, 'skipped');
        } else if (code === 429) {
          floodWait = (e.parameters && e.parameters.retry_after) || 5;
          await retry(job.id, floodWait);
        } else if (job.tries < 3) {
          await retry(job.id, 60);
        } else {
          log.error('notify failed', job.kind, e && e.message);
          await finish(job.id, 'failed');
        }
      }
    }));
    return { picked: picked.rows.length, sent };
  }

  /* Run fn once per (key, value), even when several copies of the server are running. */
  async function once(key, value, fn) {
    return db.tx(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sandiq:' + key]);
      const cur = (await q.query('SELECT value FROM meta WHERE key = $1', [key])).rows[0];
      if (cur && cur.value === value) return false;
      await q.query('INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
      await fn(q);
      return true;
    });
  }

  const everyoneWithLetters = (kind, when) => (q) => q.query(
    `INSERT INTO notif_jobs (user_id, kind, payload, dedupe, run_at)
     SELECT id, $1, '{}'::jsonb, 'once', $2 FROM users WHERE letters_count > 0 AND tg_id IS NOT NULL AND can_write
     ON CONFLICT (user_id, kind, dedupe) DO NOTHING`,
    [kind, when]
  );

  /* Time-based work: the two daily batches, "three hours left" and the opening. Called every 30 seconds. */
  async function runSchedule() {
    const now = config.now();
    const when = new Date(now);
    if (now >= config.unlockAt) { await once('opened', 'done', everyoneWithLetters('opened', when)); return; }
    if (now >= config.unlockAt - 3 * 3600e3) await once('three_hours', 'done', everyoneWithLetters('three_hours', when));
    const slot = batchSlot(now);
    if (slot) {
      await once('batch', slot, async (q) => {
        await q.query(
          `INSERT INTO notif_jobs (user_id, kind, payload, dedupe, run_at)
           SELECT id, 'batch', jsonb_build_object('n', pending_letters), $1, $2 FROM users WHERE pending_letters > 0 AND tg_id IS NOT NULL AND can_write
           ON CONFLICT (user_id, kind, dedupe) DO NOTHING`,
          [slot, when]
        );
        await q.query('UPDATE users SET pending_letters = 0 WHERE pending_letters > 0');
      });
    }
  }

  /* After a restart, anything caught mid-send goes back in line. */
  const recover = () => db.query("UPDATE notif_jobs SET status = 'due' WHERE status = 'sending'");

  /* Optional slow check of letters by a language model. Chests are sealed until 1 January, so it has time. */
  async function runModeration(limit = 20) {
    if (!config.moderationLlm || !config.anthropicKey) return { checked: 0, hidden: 0 };
    const rows = (await db.query('SELECT id, body FROM letters WHERE NOT checked AND NOT hidden ORDER BY id LIMIT $1', [limit])).rows;
    let hidden = 0;
    await Promise.all(rows.map(async (l) => {
      const flag = await llmFlags(l.body, { apiKey: config.anthropicKey, model: config.moderationModel, fetchImpl: config.fetchImpl || fetch });
      if (flag) { await hideLetter(db, l.id, { flagged: true }); hidden += 1; } else await db.query('UPDATE letters SET checked = TRUE WHERE id = $1', [l.id]);
    }));
    return { checked: rows.length, hidden };
  }

  return { enqueue, runDue, runSchedule, runModeration, recover };
}

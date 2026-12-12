/* Database operations shared by the API, the bot and the workers. */
import { SKINS } from './config.js';

export async function loadUser(q, by, value) {
  const col = { id: 'u.id', tg: 'u.tg_id', web: 'u.web_token_hash', slug: 'u.slug' }[by];
  const r = await q.query(
    `SELECT u.*, COALESCE((SELECT array_agg(item || CASE WHEN detail = '' THEN '' ELSE ':' || detail END ORDER BY item) FROM purchases WHERE user_id = u.id), '{}') AS owned
     FROM users u WHERE ${col} = $1`, [value]);
  return r.rows[0] || null;
}

export const owns = (u, item, detail = '') => !!u && (u.owned || []).includes(detail ? item + ':' + detail : item);
export const skinFree = (id) => { const s = SKINS.find((x) => x.id === id); return !!s && !s.price; };
export const skinAllowed = (u, id) => !!SKINS.find((x) => x.id === id) && (skinFree(id) || owns(u, 'skin:' + id));

/* What the mini app is allowed to know about its own user. */
export function pubMe(u) {
  if (!u || !u.slug) return null;
  return {
    slug: u.slug, name: u.name, region: u.region, lang: u.lang, skin: u.skin, count: u.letters_count,
    skins: SKINS.filter((s) => skinAllowed(u, s.id)).map((s) => s.id),
  };
}

/* Take a letter out of a chest and keep every counter honest. Returns the new count, or null if nothing changed. */
export async function hideLetter(db, letterId, { flagged = false } = {}) {
  return db.tx(async (q) => {
    const r = await q.query('UPDATE letters SET hidden = TRUE, flagged = (flagged OR $2), checked = TRUE WHERE id = $1 AND NOT hidden RETURNING chest_user_id', [letterId, flagged]);
    if (!r.rows[0]) return null;
    const u = await q.query(
      'UPDATE users SET letters_count = GREATEST(letters_count - 1, 0), pending_letters = GREATEST(pending_letters - 1, 0) WHERE id = $1 RETURNING letters_count, region',
      [r.rows[0].chest_user_id]);
    if (u.rows[0].region) await q.query('UPDATE region_counts SET letters = GREATEST(letters - 1, 0) WHERE region = $1', [u.rows[0].region]);
    return { count: u.rows[0].letters_count };
  });
}

/* Open a chest for someone who has none yet. Retries on the rare slug collision. */
export async function openChest(db, userId, { name, region, lang, randomId, now }) {
  for (let i = 0; ; i++) {
    try {
      const r = await db.query(
        'UPDATE users SET slug = $2, name = $3, region = $4, lang = COALESCE($5, lang), chest_at = $6 WHERE id = $1 AND slug IS NULL RETURNING slug',
        [userId, randomId(i < 3 ? 6 : 8), name, region, lang || null, new Date(now)]);
      return r.rows[0] ? r.rows[0].slug : null;
    } catch (e) {
      if (!(e && (e.code === '23505' || /duplicate key|unique/i.test(e.message))) || i >= 5) throw e;
    }
  }
}

export async function deleteUser(db, u) {
  await db.tx(async (q) => {
    if (u.region && u.letters_count) await q.query('UPDATE region_counts SET letters = GREATEST(letters - $2, 0) WHERE region = $1', [u.region, u.letters_count]);
    await q.query('DELETE FROM users WHERE id = $1', [u.id]);
  });
}

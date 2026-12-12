/* One small interface over two engines:
   - Postgres through "pg" when DATABASE_URL is set (production)
   - PGlite, real Postgres running inside this process, otherwise (tests and a first trial run)
   Every query returns { rows, count }. */
import fs from 'node:fs/promises';

function shape(res) {
  return { rows: res.rows || [], count: res.rowCount ?? res.affectedRows ?? 0 };
}

export async function openDb({ databaseUrl = '', pgliteDir = '', memory = false } = {}) {
  if (databaseUrl) {
    const pg = (await import('pg')).default;
    pg.types.setTypeParser(20, (v) => Number(v)); // bigint columns come back as numbers; our ids stay far below 2^53
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 20, idleTimeoutMillis: 30000 });
    pool.on('error', (e) => console.error('db pool error', e.message));
    return {
      kind: 'pg',
      query: async (text, params) => shape(await pool.query(text, params)),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const out = await fn({ query: async (text, params) => shape(await c.query(text, params)) });
          await c.query('COMMIT');
          return out;
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  if (!memory) await fs.mkdir(pgliteDir, { recursive: true });
  const lite = memory ? new PGlite() : new PGlite(pgliteDir);
  await lite.waitReady;
  return {
    kind: 'pglite',
    query: async (text, params) => shape(await lite.query(text, params)),
    tx: (fn) => lite.transaction((t) => fn({ query: async (text, params) => shape(await t.query(text, params)) })),
    close: () => lite.close(),
  };
}

export async function migrate(db) {
  const sql = await fs.readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const statements = sql.replace(/^\s*--.*$/gm, '').split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
  for (const st of statements) await db.query(st);
}

export const isUniqueViolation = (e) => e && (e.code === '23505' || /duplicate key|unique constraint/i.test(String(e.message)));

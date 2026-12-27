import { mkdirSync, readFileSync } from 'node:fs';

// Uses the PostgreSQL server in DATABASE_URL when there is one. Otherwise runs
// PGlite, which is PostgreSQL inside this process, and keeps the data in a folder.
export async function openDb({ url, dir } = {}) {
  const db = url ? await openServer(url) : await openEmbedded(dir);
  await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  return db;
}

const helpers = (query) => ({
  all: async (sql, params = []) => (await query(sql, params)).rows,
  one: async (sql, params = []) => (await query(sql, params)).rows[0],
});

async function openServer(url) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on('error', (err) => console.error('Database connection lost:', err.message));
  return {
    ...helpers((sql, params) => pool.query(sql, params)),
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(helpers((sql, params) => client.query(sql, params)));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

async function openEmbedded(dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  return {
    ...helpers((sql, params) => lite.query(sql, params)),
    exec: (sql) => lite.exec(sql),
    close: () => lite.close(),
    tx: (fn) => lite.transaction((t) => fn(helpers((sql, params) => t.query(sql, params)))),
  };
}

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const sourceFile = path.join(ROOT, 'data', 'users.json');
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL орнатылмаған. PowerShell ішінде $env:DATABASE_URL мәнін орнатыңыз.');
  process.exit(1);
}

let pool;
try {
  const raw = await readFile(sourceFile, 'utf8');
  const data = JSON.parse(raw);
  if (!data || !data.users || typeof data.users !== 'object' || Array.isArray(data.users)) {
    throw new Error('users.json пішімі жарамсыз.');
  }

  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 1,
    connectionTimeoutMillis: 10000
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_state (
      state_key TEXT PRIMARY KEY,
      state_value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const result = await pool.query(
    'SELECT state_value FROM app_state WHERE state_key = $1',
    ['users']
  );

  const incomingCount = Object.keys(data.users).length;
  if (result.rows.length) {
    const existing = result.rows[0].state_value;
    const existingCount = Object.keys(existing?.users || {}).length;
    console.log(`Neon базасында ${existingCount} аккаунт бар; JSON файлда ${incomingCount} аккаунт бар.`);
    if (existingCount > 0) {
      console.error('Қауіпсіздік үшін импорт тоқтатылды: Neon базасында аккаунттар бар. Ешбір дерек үстінен жазылған жоқ.');
      process.exitCode = 2;
    } else {
      await pool.query(
        `UPDATE app_state SET state_value = $2::jsonb, updated_at = NOW()
         WHERE state_key = $1`,
        ['users', JSON.stringify(data)]
      );
      console.log(`Дайын! Бос Neon жазбасына ${incomingCount} аккаунт көшірілді.`);
    }
  } else {
    await pool.query(
      `INSERT INTO app_state (state_key, state_value, updated_at)
       VALUES ($1, $2::jsonb, NOW())`,
      ['users', JSON.stringify(data)]
    );
    console.log(`Дайын! ${incomingCount} аккаунт Neon PostgreSQL-ге көшірілді.`);
  }
} catch (error) {
  console.error('Миграция сәтсіз аяқталды:', error.message);
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}

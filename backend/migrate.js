// ============================================================================
//  Миграция қозғалтқышы.
//  backend/migrations/*.sql файлдарын нөмірі бойынша ретімен іске қосады.
//  Қолданылған миграциялар app_meta кестесінде (schema_migrations) жазылады,
//  сондықтан қайта іске қосу қауіпсіз (idempotent).
//
//  Іске қосу:  npm run migrate
//  Тексеру:    npm run migrate -- --status
//  Бір файл:   npm run migrate -- --only 001_init.sql
// ============================================================================
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(ROOT, 'migrations');

// .env-ті сервермен бірдей ережеде оқимыз (SHESHEN_ENV_FILE басым).
async function loadEnv() {
  const file = process.env.SHESHEN_ENV_FILE || path.join(ROOT, '.env');
  try {
    const contents = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (match && !match[2].startsWith('#') && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function createPool(connectionString) {
  return new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000
  });
}

async function ensureMetaTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_meta (
      meta_key TEXT PRIMARY KEY,
      meta_value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function appliedMigrations(pool) {
  const result = await pool.query("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_migrations'");
  const value = result.rows[0]?.meta_value;
  return new Set(Array.isArray(value) ? value : []);
}

async function saveApplied(pool, list) {
  await pool.query(
    `INSERT INTO app_meta (meta_key, meta_value, updated_at)
     VALUES ('schema_migrations', $1::jsonb, NOW())
     ON CONFLICT (meta_key) DO UPDATE SET meta_value = EXCLUDED.meta_value, updated_at = NOW()`,
    [JSON.stringify(list)]
  );
}

export async function runMigrations({ connectionString, only = null, dryRun = false } = {}) {
  if (!connectionString) {
    throw new Error('DATABASE_URL орнатылмаған. Миграция тек PostgreSQL-да іске қосылады.');
  }
  const pool = createPool(connectionString);
  const report = { applied: [], skipped: [], failed: null };
  try {
    await ensureMetaTable(pool);
    const applied = await appliedMigrations(pool);
    const files = (await readdir(MIGRATIONS_DIR))
      .filter(name => name.endsWith('.sql'))
      .filter(name => !only || name === only)
      .sort();

    if (!files.length) throw new Error('migrations/ ішінде .sql файл табылмады.');

    for (const file of files) {
      if (applied.has(file)) { report.skipped.push(file); continue; }
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      if (dryRun) { report.applied.push(`${file} (dry-run)`); continue; }
      const client = await pool.connect();
      try {
        await client.query(sql);
        applied.add(file);
        await saveApplied(pool, [...applied]);
        report.applied.push(file);
        console.log(`✓ ${file}`);
      } catch (error) {
        report.failed = { file, message: error.message };
        throw new Error(`${file}: ${error.message}`);
      } finally { client.release(); }
    }
  } finally { await pool.end(); }
  return report;
}

// ── CLI ────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await loadEnv();
  const args = process.argv.slice(2);
  const statusOnly = args.includes('--status');
  const dryRun = args.includes('--dry-run');
  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('DATABASE_URL орнатылмаған.');
    console.error('Neon connection string-ті backend/.env ішіне немесе орта айнымалысына қосыңыз.');
    console.error('Тексеру үшін: npm run migrate -- --status');
    process.exit(1);
  }

  try {
    if (statusOnly) {
      const pool = createPool(connectionString);
      await ensureMetaTable(pool);
      const applied = await appliedMigrations(pool);
      const files = (await readdir(MIGRATIONS_DIR)).filter(f => f.endsWith('.sql')).sort();
      console.log('Миграциялар:');
      for (const file of files) console.log(`  ${applied.has(file) ? '✓ қолданылған' : '· күтіп тұр'}  ${file}`);
      await pool.end();
    } else {
      const report = await runMigrations({ connectionString, only, dryRun });
      console.log(`\nҚолданылды: ${report.applied.length}, өткізілді: ${report.skipped.length}`);
    }
  } catch (error) {
    console.error('Миграция сәтсіз:', error.message);
    process.exitCode = 1;
  }
}

// ============================================================================
//  Ескі app_state JSONB деректерін нормаланған кестелерге көшіру.
//
//  Идемпотентті: бірнеше рет іске қосуға болады. Бар жазбалар
//  ON CONFLICT DO NOTHING / DO UPDATE арқылы қайта жазылмайды немесе
//  ескі деректен жаңартылады (равное состояние).
//
//  Іске қосу:
//    npm run migrate:data            # көшіру
//    npm run migrate:data -- --dry-run
//    npm run migrate:data -- --backup-only
//
//  Көшіру алдында backup АВТОМАТТЫ жасалады:
//    backend/backups/app_state-<ISO уақыты>.json
// ============================================================================
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.join(ROOT, 'backups');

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

/** Бүкіл app_state кестесін JSON файлға сақтайды. */
async function backupAppState(pool) {
  await mkdir(BACKUP_DIR, { recursive: true });
  const result = await pool.query('SELECT state_key, state_value, updated_at FROM app_state ORDER BY state_key');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(BACKUP_DIR, `app_state-${stamp}.json`);
  await writeFile(file, JSON.stringify({
    createdAt: new Date().toISOString(),
    rowCount: result.rows.length,
    rows: result.rows
  }, null, 2), { mode: 0o600 });

  // Ескі backup-тарды тазалаймыз: соңғы 10 ғана қалады.
  const files = (await readdir(BACKUP_DIR)).filter(name => name.startsWith('app_state-')).sort();
  for (const old of files.slice(0, Math.max(0, files.length - 10))) {
    const { unlink } = await import('node:fs/promises');
    await unlink(path.join(BACKUP_DIR, old)).catch(() => {});
  }
  return file;
}

const dayOf = value => {
  const raw = String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
};

/** progress.completed массивін completed_items жолдарына айналдырады. */
function completedRows(userId, completed) {
  const rows = [];
  const seen = new Set();
  for (const item of Array.isArray(completed) ? completed : []) {
    const eventId = String(item?.id || '').slice(0, 100);
    if (!eventId || seen.has(eventId)) continue;
    seen.add(eventId);
    rows.push({
      userId,
      eventId,
      kind: String(item?.kind || 'task').slice(0, 40),
      title: String(item?.title || '').slice(0, 200),
      score: Number.isFinite(Number(item?.score)) ? Number(item.score) : 0,
      xp: Number.isFinite(Number(item?.xp)) ? Number(item.xp) : 0,
      onDate: dayOf(item?.date) || new Date().toISOString().slice(0, 10),
      xpRule: item?.xpRule ? String(item.xpRule).slice(0, 40) : null
    });
  }
  return rows;
}

export async function migrateData({ connectionString, dryRun = false, backupOnly = false } = {}) {
  const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false }, max: 2, connectionTimeoutMillis: 15000 });
  const summary = { users: 0, profiles: 0, progress: 0, completed: 0, aiChats: 0, prefs: 0, metricsDays: 0, backup: null, dryRun };
  try {
    // 1) BACKUP — көшіруден бұрын міндетті.
    summary.backup = await backupAppState(pool);
    console.log(`Backup сақталды: ${summary.backup}`);
    if (backupOnly) return summary;

    const stored = await pool.query("SELECT state_value FROM app_state WHERE state_key = 'users'");
    if (!stored.rows.length) {
      console.log('app_state ішінде users жазбасы жоқ — көшіретін дерек жоқ.');
      return summary;
    }
    const state = stored.rows[0].state_value || {};
    const users = state.users && typeof state.users === 'object' ? state.users : {};

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const [sub, account] of Object.entries(users)) {
        if (!account || typeof account !== 'object' || !account.email) continue;
        summary.users += 1;

        // users
        await client.query(
          `INSERT INTO users (sub, email, password_hash, session_version, role, ref_code, referred_by, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (sub) DO UPDATE SET
             email = EXCLUDED.email,
             password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
             session_version = GREATEST(users.session_version, EXCLUDED.session_version),
             ref_code = COALESCE(EXCLUDED.ref_code, users.ref_code),
             referred_by = COALESCE(EXCLUDED.referred_by, users.referred_by),
             updated_at = NOW()`,
          [
            sub,
            String(account.email).toLowerCase(),
            account.passwordHash || null,
            Number(account.sessionVersion) || 0,
            'student',
            account.refCode || null,
            account.referredBy || null,
            account.createdAt ? new Date(account.createdAt) : new Date()
          ]
        );

        // profiles
        const profile = account.profile;
        if (profile && profile.name) {
          summary.profiles += 1;
          await client.query(
            `INSERT INTO profiles (user_id, name, gender, birth_date)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, gender = EXCLUDED.gender, birth_date = EXCLUDED.birth_date, updated_at = NOW()`,
            [sub, String(profile.name).slice(0, 80), ['male', 'female', 'unspecified'].includes(profile.gender) ? profile.gender : 'unspecified', dayOf(profile.birthDate) || '2000-01-01']
          );
        }

        // progress
        const progress = account.progress;
        if (progress && typeof progress === 'object') {
          summary.progress += 1;
          await client.query(
            `INSERT INTO progress (user_id, xp, runs, best, streak, last_active_date, daily_xp_date, daily_xp)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (user_id) DO UPDATE SET
               xp = GREATEST(progress.xp, EXCLUDED.xp),
               runs = GREATEST(progress.runs, EXCLUDED.runs),
               best = GREATEST(progress.best, EXCLUDED.best),
               streak = GREATEST(progress.streak, EXCLUDED.streak),
               last_active_date = COALESCE(EXCLUDED.last_active_date, progress.last_active_date),
               daily_xp_date = COALESCE(EXCLUDED.daily_xp_date, progress.daily_xp_date),
               daily_xp = EXCLUDED.daily_xp,
               updated_at = NOW()`,
            [
              sub,
              Math.max(0, Number(progress.xp) || 0),
              Math.max(0, Number(progress.runs) || 0),
              Math.max(0, Number(progress.best) || 0),
              Math.max(0, Number(progress.streak) || 0),
              dayOf(progress.lastActiveDate),
              dayOf(progress.dailyXpDate),
              Math.max(0, Number(progress.dailyXp) || 0)
            ]
          );

          // completed_items
          for (const row of completedRows(sub, progress.completed)) {
            summary.completed += 1;
            await client.query(
              `INSERT INTO completed_items (user_id, event_id, kind, title, score, xp, on_date, xp_rule)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
               ON CONFLICT (user_id, event_id) DO NOTHING`,
              [row.userId, row.eventId, row.kind, row.title, row.score, row.xp, row.onDate, row.xpRule]
            );
          }
        }

        // ai_chats
        for (const chat of Array.isArray(account.chats) ? account.chats : []) {
          const chatId = String(chat?.id || '').slice(0, 40);
          if (!chatId) continue;
          summary.aiChats += 1;
          await client.query(
            `INSERT INTO ai_chats (user_id, chat_id, title, messages, updated_at)
             VALUES ($1,$2,$3,$4::jsonb,$5)
             ON CONFLICT (user_id, chat_id) DO UPDATE SET messages = EXCLUDED.messages, title = EXCLUDED.title, updated_at = EXCLUDED.updated_at`,
            [sub, chatId, String(chat.title || '').slice(0, 80), JSON.stringify(Array.isArray(chat.messages) ? chat.messages : []), new Date(Number(chat.updatedAt) || Date.now())]
          );
        }

        // prefs
        if (account.prefs && typeof account.prefs === 'object') {
          summary.prefs += 1;
          await client.query(
            `INSERT INTO user_prefs (user_id, prefs) VALUES ($1,$2::jsonb)
             ON CONFLICT (user_id) DO UPDATE SET prefs = EXCLUDED.prefs, updated_at = NOW()`,
            [sub, JSON.stringify(account.prefs)]
          );
        }
      }

      // metrics
      const metrics = state.metrics && typeof state.metrics === 'object' ? state.metrics : {};
      for (const [day, pages] of Object.entries(metrics)) {
        if (!dayOf(day) || !pages || typeof pages !== 'object') continue;
        summary.metricsDays += 1;
        for (const [page, count] of Object.entries(pages)) {
          await client.query(
            `INSERT INTO metrics (on_date, page, views) VALUES ($1,$2,$3)
             ON CONFLICT (on_date, page) DO UPDATE SET views = GREATEST(metrics.views, EXCLUDED.views)`,
            [day, String(page).slice(0, 80), Math.max(0, Number(count) || 0)]
          );
        }
      }

      if (dryRun) await client.query('ROLLBACK'); else await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  } finally { await pool.end(); }
  return summary;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await loadEnv();
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const backupOnly = args.includes('--backup-only');
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL орнатылмаған. Көшіру тек нақты PostgreSQL базасында іске қосылады.');
    process.exit(1);
  }
  try {
    const summary = await migrateData({ connectionString: process.env.DATABASE_URL, dryRun, backupOnly });
    console.log('\nКөшіру қорытындысы:');
    for (const [key, value] of Object.entries(summary)) {
      if (key === 'dryRun') continue;
      console.log(`  ${key.padEnd(12)} ${value}`);
    }
    if (dryRun) console.log('\n(DRY-RUN: өзгерістер кері қайтарылды, дерек жазылмады)');
  } catch (error) {
    console.error('Көшіру сәтсіз:', error.message);
    process.exitCode = 1;
  }
}

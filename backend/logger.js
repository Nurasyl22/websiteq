// Құрылымдық логтау (JSON жолдары) және аудит-лог.
// Мақсаты: сервердегі оқиғаларды машинамен оқылатын пішімде жазу,
// құпия мәндерді (пароль, токен, cookie, DATABASE_URL) ЕШҚАШАН логқа шығармау.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN_LEVEL = LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;

// Логқа түспеуі тиіс кілттер. Тексеру кіші әріппен жүреді.
const REDACT_KEYS = new Set([
  'password', 'passwordhash', 'passwordconfirm', 'newpassword', 'token', 'credential',
  'authorization', 'cookie', 'set-cookie', 'secret', 'apikey', 'api_key', 'database_url',
  'cookie_secret', 'deepseek_api_key', 'openrouter_api_key', 'groq_api_key', 'gemini_api_key',
  'ai_api_key', 'ai_base_url',
  'sentry_dsn', 'sessionversion'
]);

function redact(value, depth = 0) {
  if (depth > 6) return '[truncated]';
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map(item => redact(item, depth + 1));
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    if (REDACT_KEYS.has(String(key).toLowerCase())) { out[key] = '[redacted]'; continue; }
    out[key] = redact(inner, depth + 1);
  }
  return out;
}

function write(level, event, data) {
  if ((LEVELS[level] ?? LEVELS.info) < MIN_LEVEL) return;
  const line = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(data && typeof data === 'object' ? redact(data) : data === undefined ? {} : { value: data })
  };
  const text = JSON.stringify(line);
  if (level === 'error') process.stderr.write(text + '\n');
  else process.stdout.write(text + '\n');
}

export const log = {
  debug: (event, data) => write('debug', event, data),
  info: (event, data) => write('info', event, data),
  warn: (event, data) => write('warn', event, data),
  error: (event, data) => write('error', event, data)
};

/** Қате объектісін логтауға қауіпсіз пішімге келтіреді. */
export function errorInfo(error) {
  return {
    name: error?.name || 'Error',
    message: error?.message || String(error),
    status: error?.status || 500,
    stack: process.env.NODE_ENV === 'production' ? undefined : String(error?.stack || '').split('\n').slice(0, 6).join('\n')
  };
}

// ── Аудит-лог ────────────────────────────────────────────────────────────
// app_state ішінде 'admin:audit' кілтінде сақталады. Шектеулі айналма буфер.
export const AUDIT_KEY = 'admin:audit';
export const AUDIT_LIMIT = 500;

/**
 * @param {object} db инициализацияланған дерекқор қабаты ({ get, set })
 * @param {object} entry { actor:{sub,email}, ip, action, target, details }
 */
export async function appendAudit(db, entry) {
  const record = {
    ts: new Date().toISOString(),
    actor: { sub: entry.actor?.sub || null, email: entry.actor?.email || null },
    ip: entry.ip || null,
    action: String(entry.action || '').slice(0, 60),
    target: entry.target == null ? null : String(entry.target).slice(0, 120),
    details: entry.details ? redact(entry.details) : null
  };
  try {
    const existing = (await db.get(AUDIT_KEY)) || [];
    const list = Array.isArray(existing) ? existing : [];
    list.unshift(record);
    await db.set(AUDIT_KEY, list.slice(0, AUDIT_LIMIT));
    log.info('admin.audit', record);
  } catch (error) {
    // Аудит сәтсіз болса да негізгі әрекетті бұзбаймыз — тек логтаймыз.
    log.error('admin.audit.failed', { ...record, error: errorInfo(error) });
  }
  return record;
}

export async function readAudit(db, limit = 50) {
  const existing = (await db.get(AUDIT_KEY)) || [];
  const list = Array.isArray(existing) ? existing : [];
  return list.slice(0, Math.max(1, Math.min(500, Number(limit) || 50)));
}

// ── Sentry-ге дайын hook (кілт болса ғана қосылады) ─────────────────────
// Сыртқы тәуелділік қоспаймыз: DSN болса, оқиғаны Sentry-дің HTTP
// envelope эндпоинтіне жібереміз. DSN жоқ болса — ештеңе істемейді.
let sentryDsn = process.env.SENTRY_DSN || '';
export function sentryEnabled() { return Boolean(sentryDsn); }

export function initSentry(dsn) {
  sentryDsn = dsn || '';
  if (sentryDsn) log.info('sentry.enabled', { configured: true });
  return Boolean(sentryDsn);
}

function parseDsn(dsn) {
  const match = /^https?:\/\/([^@]+)@([^/]+)\/(\d+)$/.exec(dsn);
  if (!match) return null;
  const [, publicKey, host, projectId] = match;
  return { publicKey, host, projectId, url: `https://${host}/api/${projectId}/store/` };
}

/** Қатені Sentry-ге жіберуге тырысады. Сәтсіздік еленбейді. */
export async function captureException(error, context = {}) {
  if (!sentryDsn) return false;
  const target = parseDsn(sentryDsn);
  if (!target) return false;
  const payload = {
    event_id: globalThis.crypto?.randomUUID?.().replace(/-/g, '') || String(Date.now()),
    timestamp: new Date().toISOString(),
    platform: 'node',
    level: 'error',
    logger: 'sheshen',
    message: String(error?.message || error),
    extra: redact(context),
    tags: { source: 'backend' }
  };
  try {
    const response = await fetch(target.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=sheshen/1.0`
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000)
    });
    return response.ok;
  } catch { return false; }
}

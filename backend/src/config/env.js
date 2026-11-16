// Орта айнымалыларын оқу және қалыпқа келтіру.
// Бұл модуль `import` кезінде бір рет орындалады.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const BACKEND_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..', '..');

/** .env файлын оқып, process.env-ке қосады (бар мәндерді алмастырмайды). */
export async function loadEnvFile(file, target = process.env) {
  try {
    const contents = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (match && !match[2].startsWith('#') && target[match[1]] === undefined) {
        target[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/** Бүтін санды қауіпсіз оқиды. */
export function intEnv(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/** Логикалық мәнді оқиды: 'false'/'0'/'no' → false. */
export function boolEnv(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(String(value).toLowerCase());
}

/** Үтірмен бөлінген тізімді Set етеді (кіші әріпке келтіріп). */
export function setEnv(value) {
  return new Set(String(value || '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean));
}

/** Конфигурация объектісін құрады. */
export function buildConfig(env = process.env, backendRoot = BACKEND_ROOT) {
  return {
    backendRoot,
    envFile: env.SHESHEN_ENV_FILE || path.join(backendRoot, '.env'),
    dataDir: env.SHESHEN_DATA_DIR ? path.resolve(env.SHESHEN_DATA_DIR) : path.join(backendRoot, 'data'),
    contentDir: path.join(backendRoot, 'content'),
    frontend: path.resolve(backendRoot, '../frontend'),
    port: intEnv(env.PORT, 3000),
    host: env.HOST || '0.0.0.0',
    nodeEnv: env.NODE_ENV || 'development',
    version: env.APP_VERSION || '2.0.0',
    sessionMs: 30 * 24 * 60 * 60 * 1000,
    cookieName: 'sheshen_session',
    cookieSecret: env.COOKIE_SECRET || '',
    cookieSecure: boolEnv(env.COOKIE_SECURE, true),
    trustProxy: boolEnv(env.TRUST_PROXY, true),
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    adminEmails: setEnv(env.ADMIN_EMAILS),
    databaseUrl: env.DATABASE_URL || '',
    publicOrigin: env.PUBLIC_ORIGIN || '',
    sentryDsn: env.SENTRY_DSN || ''
  };
}

// ── Өндіріс қауіпсіздігі: қажетті айнымалыларды тексеру ──
// Хостингте (Render) құпиялар .env файлынан ЕМЕС, Environment бөлімінен келеді.
// Бұл тізім — сервер іске қосылуы үшін міндетті минимум.
export const PRODUCTION_REQUIRED = ['DATABASE_URL', 'COOKIE_SECRET', 'PUBLIC_ORIGIN', 'GOOGLE_CLIENT_ID'];

/**
 * Орта айнымалыларын тексереді. Мәндерді ЖАРИЯЛАМАЙДЫ — тек атауларын қайтарады.
 * @returns {{ok: boolean, missing: string[], invalid: {key: string, reason: string}[], warnings: string[]}}
 */
export function validateEnv(env = process.env, { production = false } = {}) {
  const missing = [];
  const invalid = [];
  const warnings = [];
  const has = key => String(env[key] ?? '').trim().length > 0;

  if (!has('COOKIE_SECRET')) {
    (production ? missing : warnings).push('COOKIE_SECRET');
  } else if (String(env.COOKIE_SECRET).length < 32) {
    // Сессия қолтаңбасы осы мәнге сүйенеді: қысқа болса, кіру жұмыс істемейді.
    if (production) invalid.push({ key: 'COOKIE_SECRET', reason: 'кемінде 32 таңба болуы керек' });
    else warnings.push('COOKIE_SECRET');
  }

  if (!has('DATABASE_URL')) {
    (production ? missing : warnings).push('DATABASE_URL');
  } else if (!/^postgres(ql)?:\/\//i.test(String(env.DATABASE_URL))) {
    invalid.push({ key: 'DATABASE_URL', reason: 'postgresql:// немесе postgres:// болуы керек' });
  }

  if (!has('GOOGLE_CLIENT_ID')) {
    (production ? missing : warnings).push('GOOGLE_CLIENT_ID');
  }

  if (!has('PUBLIC_ORIGIN')) {
    if (production) missing.push('PUBLIC_ORIGIN');
  } else {
    const origin = String(env.PUBLIC_ORIGIN);
    if (!/^https?:\/\//i.test(origin)) {
      invalid.push({ key: 'PUBLIC_ORIGIN', reason: 'http:// немесе https:// болуы керек' });
    } else if (production && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(origin)) {
      // Жергілікті .env көшірілсе, CSRF тексерісі нақты доменді қабылдамайды
      // және шақыру сілтемелері/localhost-қа бағытталады.
      invalid.push({ key: 'PUBLIC_ORIGIN', reason: 'өндірісте нақты домен болуы керек (localhost емес)' });
    }
  }

  // ── AI провайдерлері ──
  // Кастомный (OpenAI-үйлесімді) провайдер: AI_BASE_URL мен AI_MODEL бірге
  // берілуі керек. Тек біреуі болса, провайдер үнсіз іске қосылмайды —
  // сол себепті бұл жағдай ескерту ретінде көрсетіледі.
  const hasBase = has('AI_BASE_URL');
  const hasModel = has('AI_MODEL');
  if (hasBase !== hasModel) {
    warnings.push(hasBase ? 'AI_MODEL' : 'AI_BASE_URL');
  }
  if (hasBase) {
    const base = String(env.AI_BASE_URL).trim();
    if (!/^https?:\/\//i.test(base)) {
      invalid.push({ key: 'AI_BASE_URL', reason: 'http:// немесе https:// болуы керек' });
    }
  }
  if (!hasBase && !has('DEEPSEEK_API_KEY') && !has('OPENROUTER_API_KEY')) {
    warnings.push('AI провайдері жоқ (AI_BASE_URL, DEEPSEEK_API_KEY немесе OPENROUTER_API_KEY)');
  }

  // HTTPS сайтында Secure жоқ cookie браузерде қабылданбауы мүмкін.
  if (production && env.COOKIE_SECURE !== undefined && String(env.COOKIE_SECURE).toLowerCase() === 'false') {
    warnings.push('COOKIE_SECURE=false (өндірісте true болуы керек)');
  }

  return { ok: missing.length === 0 && invalid.length === 0, missing, invalid, warnings };
}

export { BACKEND_ROOT };

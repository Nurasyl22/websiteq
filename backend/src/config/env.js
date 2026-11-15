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
    sentryDsn: env.SENTRY_DSN || '',
    telegramToken: env.TELEGRAM_BOT_TOKEN || '',
    telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET || ''
  };
}

export { BACKEND_ROOT };

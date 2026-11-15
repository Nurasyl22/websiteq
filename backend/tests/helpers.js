// ============================================================================
//  Тесттерге арналған көмекші: серверді оқшау ортада көтереді.
//
//  МАҢЫЗДЫ: нақты Neon базасына ЕШҚАШАН қосылмайды.
//  DATABASE_URL-ды босқа мәжбүрлейміз (JSON fallback режимі) және
//  деректер бумасын уақытша каталогқа бағыттаймыз.
// ============================================================================
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(BACKEND, 'server.js');

/** Бос порт табады. */
export async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Серверді іске қосады.
 * @returns {{base, dir, stop, env}}
 */
export async function startServer({ users = {}, content = null, extraEnv = {} } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sheshen-test-'));
  const dataDir = path.join(dir, 'data');
  await mkdir(dataDir, { recursive: true });

  // Бастапқы деректер (тесттер өз қолымен құрады).
  // users.json сервер оқитын SHESHEN_DATA_DIR ішінде болуы керек.
  if (Object.keys(users).length) {
    await writeFile(path.join(dataDir, 'users.json'), JSON.stringify({ users }), { mode: 0o600 });
  }
  if (content) await writeFile(path.join(dataDir, 'content.json'), JSON.stringify(content));

  const port = await freePort();
  const envFile = path.join(dir, '.env');
  const extraLines = Object.entries(extraEnv).map(([key, value]) => `${key}=${value}`);
  await writeFile(envFile, [
    `PORT=${port}`,
    'HOST=127.0.0.1',
    'COOKIE_SECURE=false',
    'TRUST_PROXY=false',
    'COOKIE_SECRET=test-secret-only-for-tests-0123456789abcdef',
    'GOOGLE_CLIENT_ID=',
    'ADMIN_EMAILS=admin@example.com',
    'DATABASE_URL=',
    'NODE_ENV=test',
    'LOG_LEVEL=error',
    ...extraLines
  ].join('\n'));

  const env = {
    ...process.env,
    SHESHEN_ENV_FILE: envFile,
    SHESHEN_DATA_DIR: dataDir,
    DATABASE_URL: '',
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    PORT: String(port)
  };
  // Тесттер нақты Telegram-ға ЕШҚАШАН жазбауы керек: ата-ана үдерістің
  // айнымалыларында қалған токенді өшіреміз (мән тек extraEnv арқылы келеді).
  for (const key of Object.keys(env)) {
    if (key.startsWith('TELEGRAM_') && !(key in extraEnv)) delete env[key];
  }

  const child = spawn(process.execPath, [SERVER], { cwd: BACKEND, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  const stdout = [];
  child.stdout.on('data', chunk => stdout.push(chunk.toString()));

  const base = `http://127.0.0.1:${port}`;
  // Дайын болғанша күтеміз.
  const deadline = Date.now() + 20000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Сервер іске қосылмады: ${stderr}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) break;
    } catch { /* әлі көтерілмеді */ }
    if (Date.now() > deadline) throw new Error(`Сервер көтерілмеді (timeout). stderr: ${stderr}`);
    await new Promise(resolve => setTimeout(resolve, 150));
  }

  const stop = async () => {
    child.kill('SIGKILL');
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  };
  return { base, dir, dataDir, port, env, stop, logs: () => ({ stdout: stdout.join(''), stderr }) };
}

/**
 * Cookie бар fetch көмекшісі.
 */
export function makeClient(base) {
  let cookie = '';
  const request = async (pathname, { method = 'GET', body, headers = {}, raw = false } = {}) => {
    const options = { method, headers: { ...headers }, redirect: 'manual' };
    if (cookie) options.headers.cookie = cookie;
    if (body !== undefined) {
      if (typeof body === 'string') { options.body = body; }
      else { options.body = JSON.stringify(body); options.headers['content-type'] = 'application/json'; }
    }
    const response = await fetch(`${base}${pathname}`, options);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      cookie = pair.endsWith('=') ? '' : pair;
    }
    if (raw) return response;
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, headers: response.headers, data, cookie };
  };
  return { request, get cookie() { return cookie; }, clear() { cookie = ''; } };
}

/** Тесттік аккаунт жасауға арналған хэш (scrypt). */
export async function hashPasswordForTest(password, salt = 'testsalt') {
  const { scrypt } = await import('node:crypto');
  const { promisify } = await import('node:util');
  const derive = promisify(scrypt);
  const derived = await derive(password, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}

import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rename, unlink, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt, createHmac, timingSafeEqual, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import pg from 'pg';

const { Pool } = pg;

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(ROOT, '../frontend');
const DATA_DIR = path.join(ROOT, 'data');
const CONTENT_DIR = path.join(ROOT, 'content');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const scrypt = promisify(scryptCallback);

async function loadEnv() {
  try {
    const contents = (await readFile(path.join(ROOT, '.env'), 'utf8')).replace(/^\uFEFF/, '');
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (match && !match[2].startsWith('#') && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

await loadEnv();
const env = process.env;
const PORT = Number(env.PORT || 3000);
const HOST = env.HOST || '0.0.0.0';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'sheshen_session';
const COOKIE_SECRET = env.COOKIE_SECRET || '';
const GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_ID || '';
const ADMIN_EMAILS = new Set((env.ADMIN_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID || undefined);
let gameQuestions = JSON.parse(await readFile(path.join(CONTENT_DIR, 'game-questions.json'), 'utf8'));
let gameAnswers = JSON.parse(await readFile(path.join(CONTENT_DIR, 'game-answers.json'), 'utf8'));
let wordGames = JSON.parse(await readFile(path.join(CONTENT_DIR, 'word-games.json'), 'utf8'));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const loginAttempts = new Map();
let userDb = { users: {} };
let usersSaveQueue = Promise.resolve();
const DATABASE_URL = env.DATABASE_URL || '';
const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : null;

if (!pool && (env.RENDER === 'true' || env.RENDER_EXTERNAL_URL)) {
  throw new Error('DATABASE_URL орнатылмаған. Render Environment бөліміне Neon PostgreSQL адресін қосыңыз.');
}

await mkdir(DATA_DIR, { recursive: true });

async function readLocalUsers() {
  try {
    const storedUsers = await readFile(USERS_FILE, 'utf8');
    if (storedUsers.trim()) {
      const parsed = JSON.parse(storedUsers);
      if (parsed && parsed.users && typeof parsed.users === 'object') return parsed;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { users: {} };
}

if (pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_state (
      state_key TEXT PRIMARY KEY,
      state_value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const stored = await pool.query(
    'SELECT state_value FROM app_state WHERE state_key = $1',
    ['users']
  );

  if (stored.rows.length) {
    userDb = stored.rows[0].state_value;
    console.log('Қолданушы деректері Neon PostgreSQL базасынан жүктелді.');
  } else {
    // First deployment: migrate the local JSON backup only if the Neon row is empty.
    userDb = await readLocalUsers();
    await pool.query(
      `INSERT INTO app_state (state_key, state_value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (state_key) DO NOTHING`,
      ['users', JSON.stringify(userDb)]
    );
    const verified = await pool.query(
      'SELECT state_value FROM app_state WHERE state_key = $1',
      ['users']
    );
    userDb = verified.rows[0]?.state_value || userDb;
    console.log(`Neon PostgreSQL бастапқы деректері дайын. Аккаунт саны: ${Object.keys(userDb.users || {}).length}`);
  }
} else {
  userDb = await readLocalUsers();
  console.warn('DATABASE_URL жоқ: жергілікті JSON файл режимі қолданылып жатыр. Render-де бұл режим тұрақты емес.');
}

if (!userDb || typeof userDb.users !== 'object' || Array.isArray(userDb.users)) {
  throw new Error('Дерекқордағы users деректері жарамсыз. Базаны тексеріңіз.');
}

// Load editable learning content from Neon when available; seed it from JSON files once.
if (pool) {
  const contentDefaults = { gameQuestions, gameAnswers, wordGames };
  for (const [key, fallback] of Object.entries(contentDefaults)) {
    const stateKey = `content:${key}`;
    const storedContent = await pool.query('SELECT state_value FROM app_state WHERE state_key = $1', [stateKey]);
    if (storedContent.rows.length) {
      if (key === 'gameQuestions') gameQuestions = storedContent.rows[0].state_value;
      if (key === 'gameAnswers') gameAnswers = storedContent.rows[0].state_value;
      if (key === 'wordGames') wordGames = storedContent.rows[0].state_value;
    } else {
      await pool.query('INSERT INTO app_state (state_key, state_value) VALUES ($1, $2::jsonb) ON CONFLICT (state_key) DO NOTHING', [stateKey, JSON.stringify(fallback)]);
    }
  }
}

async function saveAdminContent(next) {
  if (!pool) throw Object.assign(new Error('Контентті тұрақты сақтау үшін DATABASE_URL қажет.'), { status: 503 });
  const entries = Object.entries(next);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [key, value] of entries) {
      await client.query(
        `INSERT INTO app_state (state_key, state_value, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (state_key) DO UPDATE SET state_value = EXCLUDED.state_value, updated_at = NOW()`,
        [`content:${key}`, JSON.stringify(value)]
      );
    }
    await client.query('COMMIT');
    if (next.gameQuestions) gameQuestions = next.gameQuestions;
    if (next.gameAnswers) gameAnswers = next.gameAnswers;
    if (next.wordGames) wordGames = next.wordGames;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

async function saveUsers() {
  const snapshot = JSON.stringify(userDb);
  const save = usersSaveQueue.catch(() => {}).then(async () => {
    if (pool) {
      await pool.query(
        `INSERT INTO app_state (state_key, state_value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (state_key)
         DO UPDATE SET state_value = EXCLUDED.state_value, updated_at = NOW()`,
        ['users', snapshot]
      );
      return;
    }

    const temp = `${USERS_FILE}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
    try {
      await writeFile(temp, snapshot, { mode: 0o600 });
      await rename(temp, USERS_FILE);
    } catch (error) {
      await unlink(temp).catch(() => {});
      throw error;
    }
  });
  usersSaveQueue = save;
  await save;
}

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extraHeaders });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 5 * 1024 * 1024) throw Object.assign(new Error('Сұрау тым үлкен (5 MB шегі).'), { status: 413 });
  }
  try { return JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('Сұрау пішімі қате.'), { status: 400 }); }
}

function sign(payload) { return createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url'); }
function sessionFor(user) {
  const payload = Buffer.from(JSON.stringify({ sub: user.sub, email: user.email, exp: Date.now() + SESSION_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
function cookieOptions(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`;
}
function getSession(req) {
  if (COOKIE_SECRET.length < 32) return null;
  const cookie = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE_NAME}=`));
  const token = cookie?.slice(COOKIE_NAME.length + 1);
  if (!token) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const user = userDb.users[session.sub];
    if (!user || session.exp < Date.now()) return null;
    return user;
  } catch { return null; }
}
function isAdmin(user) {
  return Boolean(user?.email && ADMIN_EMAILS.has(String(user.email).trim().toLowerCase()));
}

async function verifiedGoogleUser(idToken) {
  if (!GOOGLE_CLIENT_ID) throw Object.assign(new Error('Google кіруі бапталмаған. GOOGLE_CLIENT_ID мәнін backend/.env файлына енгізіңіз.'), { status: 503 });
  if (typeof idToken !== 'string' || idToken.length > 8192) throw Object.assign(new Error('Google растау дерегі жарамсыз.'), { status: 400 });
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch { throw Object.assign(new Error('Google аккаунтын растау сәтсіз аяқталды. Қайта кіріп көріңіз.'), { status: 401 }); }
  const email = String(payload?.email || '').toLowerCase();
  if (!payload?.sub || payload.email_verified !== true || !email.endsWith('@gmail.com')) {
    throw Object.assign(new Error('Расталған Gmail аккаунтын қолданыңыз.'), { status: 403 });
  }
  return { sub: payload.sub, email };
}

function userByEmail(email) {
  return Object.values(userDb.users).find(user => user.email === email) || null;
}
function passwordIsValid(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}
function parseProfile(value) {
  const name = String(value?.name || '').trim().replace(/\s+/g, ' ');
  const gender = String(value?.gender || '');
  const birthDate = String(value?.birthDate || '');
  if (name.length < 2 || name.length > 80) throw Object.assign(new Error('Аты-жөніңізді 2–80 таңба аралығында енгізіңіз.'), { status: 400 });
  if (!['male', 'female', 'unspecified'].includes(gender)) throw Object.assign(new Error('Жынысты тізімнен таңдаңыз.'), { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw Object.assign(new Error('Туған күніңізді таңдаңыз.'), { status: 400 });
  const parsedDate = new Date(`${birthDate}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== birthDate || birthDate > new Date().toISOString().slice(0, 10)) {
    throw Object.assign(new Error('Туған күн дұрыс емес немесе болашақ күнді таңдадыңыз.'), { status: 400 });
  }
  return { name, gender, birthDate };
}
function todayInKazakhstan() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function blankProgress() {
  return { xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] };
}
function upgradeTodaysQuizRewards(progress, today) {
  const oldResults = (progress.completed || []).filter(item => item.kind === 'quiz' && item.date === today && item.xpRule !== 'correct-answer-5');
  if (!oldResults.length) return false;
  if (progress.dailyXpDate !== today) {
    progress.dailyXpDate = today;
    progress.dailyXp = 0;
  }
  progress.dailyXp = Number(progress.dailyXp) || 0;
  progress.xp = Number(progress.xp) || 0;
  for (const item of [...oldResults].reverse()) {
    const previousXp = Math.max(0, Number(item.xp) || 0);
    const expectedXp = Math.max(0, Number(item.score) || 0) * 5;
    const earned = Math.min(Math.max(0, expectedXp - previousXp), Math.max(0, 150 - progress.dailyXp));
    item.xp = previousXp + earned;
    item.xpRule = 'correct-answer-5';
    progress.xp += earned;
    progress.dailyXp += earned;
  }
  return true;
}
function weekStartInKazakhstan(day) {
  const date = new Date(`${day}T00:00:00.000Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}
async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = await scrypt(password, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}
async function passwordMatches(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const derived = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
function loginRateLimited(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || record.until < now) { loginAttempts.set(ip, { count: 0, until: now + 15 * 60 * 1000 }); return false; }
  return record.count >= 10;
}
function failedLogin(ip) {
  const record = loginAttempts.get(ip) || { count: 0, until: Date.now() + 15 * 60 * 1000 };
  record.count += 1;
  loginAttempts.set(ip, record);
}

async function serveStatic(req, res, pathname) {
  const decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const user = getSession(req);
  if (decoded.toLowerCase() === '/admin.html' && !user) {
    res.writeHead(302, { Location: '/login.html', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (decoded.toLowerCase() === '/admin.html' && !isAdmin(user)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end('Әкімші рұқсаты қажет.');
  }
  if (decoded.toLowerCase().endsWith('.html') && decoded.toLowerCase() !== '/login.html' && !user) {
    res.writeHead(302, { Location: '/login.html', 'Cache-Control': 'no-store' });
    return res.end();
  }
  const target = path.resolve(FRONTEND, `.${decoded}`);
  if (target !== FRONTEND && !target.startsWith(`${FRONTEND}${path.sep}`)) return json(res, 403, { message: 'Қолжетімсіз жол.' });
  try {
    const info = await stat(target);
    if (!info.isFile()) return json(res, 404, { message: 'Бет табылмады.' });
    res.writeHead(200, { 'Content-Type': mime[path.extname(target).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    createReadStream(target).pipe(res);
  } catch { json(res, 404, { message: 'Бет табылмады.' }); }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/api/health') {
      if (pool) await pool.query('SELECT 1');
      return json(res, 200, { ok: true, database: pool ? 'connected' : 'local-file' });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/config') return json(res, 200, { googleClientId: GOOGLE_CLIENT_ID });
    if (req.method === 'GET' && url.pathname === '/api/auth/session') {
      const user = getSession(req);
      return json(res, 200, { authenticated: Boolean(user), email: user?.email || null, isAdmin: isAdmin(user) });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/overview') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Әкімші панеліне кіру үшін аккаунтқа кіріңіз.' });
      if (!isAdmin(user)) return json(res, 403, { message: 'Бұл бөлім тек әкімшіге арналған.' });
      const users = Object.entries(userDb.users).map(([sub, account]) => ({
        id: sub,
        email: account.email,
        name: account.profile?.name || 'Аты көрсетілмеген',
        xp: Number(account.progress?.xp) || 0,
        runs: Number(account.progress?.runs) || 0,
        best: Number(account.progress?.best) || 0,
        streak: Number(account.progress?.streak) || 0,
        createdAt: account.createdAt || null
      })).sort((a, b) => b.xp - a.xp || a.email.localeCompare(b.email));
      return json(res, 200, { users, totals: {
        users: users.length,
        xp: users.reduce((sum, account) => sum + account.xp, 0),
        quizzes: users.reduce((sum, account) => sum + account.runs, 0)
      } });
    }
    if (url.pathname.startsWith('/api/admin/') && url.pathname !== '/api/admin/overview') {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл әрекет тек әкімшіге арналған.' });

      if (req.method === 'GET' && url.pathname === '/api/admin/content') {
        return json(res, 200, { gameQuestions, gameAnswers, wordGames });
      }
      if (req.method === 'PUT' && url.pathname === '/api/admin/content') {
        const body = await readBody(req);
        const next = {};
        if (body.gameQuestions !== undefined) {
          if (!Array.isArray(body.gameQuestions) || body.gameQuestions.length < 1 || body.gameQuestions.length > 5000) return json(res, 400, { message: 'Сұрақтар тізімі жарамсыз.' });
          const ids = new Set();
          for (const q of body.gameQuestions) {
            if (!q || typeof q.id !== 'string' || !q.id.trim() || ids.has(q.id) || typeof q.prompt !== 'string' || !q.prompt.trim() || !Array.isArray(q.options) || q.options.length < 2 || q.options.some(o => !o || typeof o.id !== 'string' || typeof o.label !== 'string')) return json(res, 400, { message: 'Сұрақтар JSON құрылымы қате немесе ID қайталанған.' });
            ids.add(q.id);
          }
          next.gameQuestions = body.gameQuestions;
        }
        if (body.gameAnswers !== undefined) {
          if (!body.gameAnswers || typeof body.gameAnswers !== 'object' || Array.isArray(body.gameAnswers)) return json(res, 400, { message: 'Дұрыс жауаптар форматы жарамсыз.' });
          const questionIds = new Set((next.gameQuestions || gameQuestions).map(q => q.id));
          for (const [id, answer] of Object.entries(body.gameAnswers)) {
            const q = (next.gameQuestions || gameQuestions).find(item => item.id === id);
            if (!questionIds.has(id) || !q || !q.options.some(option => option.id === answer)) return json(res, 400, { message: `Дұрыс жауап қате: ${id}` });
          }
          next.gameAnswers = body.gameAnswers;
        }
        if (body.wordGames !== undefined) {
          if (!Array.isArray(body.wordGames) || body.wordGames.length < 1 || body.wordGames.length > 2000) return json(res, 400, { message: 'Сөз ойындары тізімі жарамсыз.' });
          const ids = new Set();
          for (const item of body.wordGames) {
            if (!item || typeof item.id !== 'string' || ids.has(item.id) || typeof item.quote !== 'string' || typeof item.author !== 'string' || typeof item.start !== 'string' || typeof item.end !== 'string' || !Array.isArray(item.optionsAuthor) || !Array.isArray(item.optionsEnd)) return json(res, 400, { message: 'Сөз ойынының JSON құрылымы қате немесе ID қайталанған.' });
            ids.add(item.id);
          }
          next.wordGames = body.wordGames;
        }
        if (!Object.keys(next).length) return json(res, 400, { message: 'Сақтайтын контент берілмеді.' });
        await saveAdminContent(next);
        return json(res, 200, { saved: true, message: 'Контент Neon базасына сақталды.' });
      }
      const userMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (userMatch && req.method === 'PATCH') {
        const id = decodeURIComponent(userMatch[1]);
        const target = userDb.users[id];
        if (!target) return json(res, 404, { message: 'Қолданушы табылмады.' });
        const body = await readBody(req);
        target.profile ||= { name: 'Қолданушы', gender: 'unspecified', birthDate: '2000-01-01' };
        if (body.name !== undefined) {
          const name = String(body.name).trim().replace(/\s+/g, ' ');
          if (name.length < 2 || name.length > 80) return json(res, 400, { message: 'Аты 2–80 таңба болуы керек.' });
          target.profile.name = name;
        }
        target.progress ||= blankProgress();
        for (const field of ['xp', 'runs', 'best', 'streak']) {
          if (body[field] !== undefined) {
            const value = Number(body[field]);
            if (!Number.isSafeInteger(value) || value < 0 || value > 100000000) return json(res, 400, { message: `${field} мәні жарамсыз.` });
            target.progress[field] = value;
          }
        }
        await saveUsers();
        return json(res, 200, { saved: true });
      }
      if (userMatch && req.method === 'DELETE') {
        const id = decodeURIComponent(userMatch[1]);
        const target = userDb.users[id];
        if (!target) return json(res, 404, { message: 'Қолданушы табылмады.' });
        if (target.email?.toLowerCase() === admin.email?.toLowerCase()) return json(res, 400, { message: 'Өз әкімші аккаунтыңызды бұл жерден өшіре алмайсыз.' });
        delete userDb.users[id];
        await saveUsers();
        return json(res, 200, { deleted: true });
      }
      return json(res, 404, { message: 'Әкімші API жолы табылмады.' });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/profile') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Профильді көру үшін жүйеге кіріңіз.' });
      return json(res, 200, { email: user.email, profile: user.profile || null });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/profile') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Профильді сақтау үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      user.profile = parseProfile(body.profile);
      await saveUsers();
      return json(res, 200, { saved: true, profile: user.profile });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/progress') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Үлгерімді көру үшін жүйеге кіріңіз.' });
      user.progress ||= blankProgress();
      if (upgradeTodaysQuizRewards(user.progress, todayInKazakhstan())) await saveUsers();
      return json(res, 200, { progress: user.progress });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/game-questions') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Ойынды бастау үшін жүйеге кіріңіз.' });
      const today = todayInKazakhstan();
      if (user.progress && upgradeTodaysQuizRewards(user.progress, today)) await saveUsers();
      const completedToday = (user.progress?.completed || []).filter(item => item.kind === 'quiz' && item.date === today).length;
      const legacyInHistory = (user.progress?.completed || []).some(item => item.kind === 'quiz' && item.id === `quiz:${today}`);
      const legacyCompleted = Boolean(user.progress?.done?.[`quiz:${today}`]) && !legacyInHistory;
      const attemptsUsed = completedToday + Number(legacyCompleted);
      if (attemptsUsed >= 1) return json(res, 409, { message: 'Бүгінгі квизді орындадыңыз. Ертең қайта ойнаңыз.' });
      const nextAttempt = attemptsUsed + 1;
      let challenge = user.activeQuiz;
      if (!challenge || challenge.date !== today || challenge.attempt !== nextAttempt || challenge.expiresAt <= Date.now()) {
        const pool = [...gameQuestions];
        for (let i = pool.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const questions = pool.slice(0, 10);
        challenge = { date: today, attempt: nextAttempt, expiresAt: Date.now() + 30 * 60 * 1000, questionIds: questions.map(question => question.id) };
        user.activeQuiz = challenge;
        await saveUsers();
      }
      const questionById = new Map(gameQuestions.map(question => [question.id, question]));
      return json(res, 200, { questions: challenge.questionIds.map(id => questionById.get(id)).filter(Boolean), attempt: challenge.attempt });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/progress') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Үлгерімді сақтау үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      const kind = String(body.kind || '');
      const eventId = String(body.eventId || '');
      const title = String(body.title || '').trim().slice(0, 120);
      if (!['daily', 'quiz'].includes(kind) || !/^[\w:-]{1,100}$/.test(eventId) || !title) {
        return json(res, 400, { message: 'Үлгерім деректері дұрыс емес.' });
      }
      let score = 1;
      if (kind === 'quiz') {
        const answers = body.answers;
        const challenge = user.activeQuiz;
        if (!challenge || challenge.date !== todayInKazakhstan() || challenge.expiresAt <= Date.now()) return json(res, 409, { message: 'Квиз уақыты аяқталды. Жаңа сұрақтар алып, қайта ойнаңыз.' });
        if (eventId !== `quiz:${challenge.date}:${challenge.attempt}`) return json(res, 400, { message: 'Квиз нөмірі сәйкес емес.' });
        if (!Array.isArray(answers) || answers.length !== challenge.questionIds.length) return json(res, 400, { message: 'Квиздің барлық жауабын жіберіңіз.' });
        const answerMap = new Map();
        for (const answer of answers) {
          if (!answer || typeof answer.questionId !== 'string' || typeof answer.answerId !== 'string' || answerMap.has(answer.questionId)) return json(res, 400, { message: 'Квиз жауаптарының пішімі қате.' });
          answerMap.set(answer.questionId, answer.answerId);
        }
        const questionById = new Map(gameQuestions.map(question => [question.id, question]));
        const challengeIds = new Set(challenge.questionIds);
        if (answerMap.size !== challengeIds.size || [...answerMap.keys()].some(id => !challengeIds.has(id))) return json(res, 400, { message: 'Бұл квизге берілген сұрақтар сәйкес емес.' });
        const challengeQuestions = challenge.questionIds.map(id => questionById.get(id)).filter(Boolean);
        if (challengeQuestions.length !== challengeIds.size) return json(res, 500, { message: 'Квиз сұрақтары табылмады.' });
        for (const question of challengeQuestions) {
          const selected = answerMap.get(question.id);
          if (!selected || !question.options.some(option => option.id === selected)) return json(res, 400, { message: 'Жауап нұсқасы дұрыс емес.' });
        }
        score = challengeQuestions.reduce((total, question) => total + Number(answerMap.get(question.id) === gameAnswers[question.id]), 0);
      }
      user.progress ||= blankProgress();
      const progress = user.progress;
      const today = todayInKazakhstan();
      progress.done ||= {};
      progress.completed ||= [];
      progress.weeklyScores ||= {};
      for (const item of progress.completed || []) progress.done[item.id] ||= item.date;
      if (progress.dailyXpDate !== today) { progress.dailyXpDate = today; progress.dailyXp = 0; }
      progress.dailyXp = Number(progress.dailyXp) || 0;
      const retentionDate = new Date(`${today}T00:00:00.000Z`);
      retentionDate.setUTCDate(retentionDate.getUTCDate() - 90);
      const keepSince = retentionDate.toISOString().slice(0, 10);
      for (const [id, date] of Object.entries(progress.done)) {
        if (!id.startsWith('task_') && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < keepSince) delete progress.done[id];
      }
      const activeWeek = weekStartInKazakhstan(today);
      for (const [weekId, week] of Object.entries(progress.weeklyScores)) {
        if (weekId < activeWeek && (!week.ready || progress.done[`weekly:${weekId}`])) delete progress.weeklyScores[weekId];
      }
      const validId = kind === 'daily' ? eventId === `daily:${today}`
        : new RegExp(`^quiz:${today}:[12]$`).test(eventId);
      if (!validId) return json(res, 400, { message: 'Бұл тапсырманың ID-і дұрыс емес.' });
      if (progress.done[eventId]) return json(res, 200, { saved: false, progress, duplicate: true });
      const yesterdayDate = new Date(`${today}T00:00:00.000Z`);
      yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
      const yesterday = yesterdayDate.toISOString().slice(0, 10);
      if (progress.lastActiveDate !== today) progress.streak = progress.lastActiveDate === yesterday ? (progress.streak || 0) + 1 : 1;
      progress.lastActiveDate = today;
      const scoreReward = kind === 'daily' ? 8 : score * 5;
      const earned = Math.min(scoreReward, Math.max(0, 150 - progress.dailyXp));
      const xp = earned;
      progress.xp = (progress.xp || 0) + xp;
      progress.dailyXp += xp;
      if (kind === 'quiz') {
        progress.runs = (progress.runs || 0) + 1;
        progress.best = Math.max(progress.best || 0, score);
      }
      const completed = [{ id: eventId, kind, title, date: today, score, xp, ...(kind === 'quiz' ? { xpRule: 'correct-answer-5' } : {}) }];
      if (kind === 'quiz') delete user.activeQuiz;
      progress.done[eventId] = today;
      progress.completed.unshift(...completed);
      progress.completed = progress.completed.slice(0, 200);
      await saveUsers();
      return json(res, 201, { saved: true, progress });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/word-games') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Ойын бастау үшін жүйеге кіріңіз.' });
      const type = url.searchParams.get('type');
      if (!['author', 'continuation'].includes(type)) return json(res, 400, { message: 'Ойын түрі жарамсыз.' });
      const today = todayInKazakhstan();
      user.progress ||= blankProgress();
      if (user.progress.done?.[type + ':' + today]) return json(res, 409, { message: 'Бұл ойынды бүгін орындадыңыз. Ертең қайта ойнаңыз.' });
      let challenge = user.activeWordGames?.[type];
      if (!challenge || challenge.date !== today || challenge.expiresAt <= Date.now()) {
        const pool = [...wordGames].sort(() => Math.random() - 0.5).slice(0, 10);
        challenge = { date: today, expiresAt: Date.now() + 30 * 60 * 1000, ids: pool.map(item => item.id) };
        user.activeWordGames ||= {}; user.activeWordGames[type] = challenge; await saveUsers();
      }
      const byId = new Map(wordGames.map(item => [item.id, item]));
      const questions = challenge.ids.map(id => { const item = byId.get(id); const correct = type === 'author' ? item.author : item.end; const options = type === 'author' ? item.optionsAuthor : item.optionsEnd; return { id: item.id, prompt: type === 'author' ? '«' + item.quote + '» сөзінің авторын тап.' : '«' + item.start + ' …» сөйлемін жалғастыр.', options: [...options].sort(() => Math.random() - 0.5), correct }; });
      return json(res, 200, { questions: questions.map(({ correct, ...q }) => q) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/word-games') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Нәтиже сақтау үшін жүйеге кіріңіз.' });
      const body = await readBody(req), type = String(body.type || '');
      if (!['author', 'continuation'].includes(type) || !Array.isArray(body.answers)) return json(res, 400, { message: 'Ойын нәтижесі жарамсыз.' });
      const today = todayInKazakhstan(); user.progress ||= blankProgress(); const progress = user.progress; progress.done ||= {}; progress.completed ||= [];
      const eventId = type + ':' + today; if (progress.done[eventId]) return json(res, 409, { message: 'Бұл ойынды бүгін орындадыңыз.' });
      const challenge = user.activeWordGames?.[type]; if (!challenge || challenge.date !== today || challenge.expiresAt <= Date.now() || body.answers.length !== challenge.ids.length) return json(res, 409, { message: 'Ойынның уақыты аяқталды. Қайта жүктеңіз.' });
      const answers = new Map(); for (const item of body.answers) { if (!item || typeof item.id !== 'string' || typeof item.value !== 'string' || answers.has(item.id)) return json(res, 400, { message: 'Жауаптар жарамсыз.' }); answers.set(item.id, item.value); }
      if (challenge.ids.some(id => !answers.has(id))) return json(res, 400, { message: 'Барлық сұраққа жауап беріңіз.' });
      const bank = new Map(wordGames.map(item => [item.id, item])); const score = challenge.ids.reduce((total, id) => { const item = bank.get(id); return total + Number(answers.get(id) === (type === 'author' ? item.author : item.end)); }, 0);
      if (progress.dailyXpDate !== today) { progress.dailyXpDate = today; progress.dailyXp = 0; } progress.dailyXp = Number(progress.dailyXp) || 0;
      const yesterdayDate = new Date(`${today}T00:00:00.000Z`); yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1); const yesterday = yesterdayDate.toISOString().slice(0, 10); if (progress.lastActiveDate !== today) progress.streak = progress.lastActiveDate === yesterday ? (progress.streak || 0) + 1 : 1; progress.lastActiveDate = today;
      const xp = Math.min(score * 5, Math.max(0, 150 - progress.dailyXp)); progress.xp = (Number(progress.xp) || 0) + xp; progress.dailyXp += xp; progress.done[eventId] = today; progress.completed.unshift({ id: eventId, kind: type, title: type === 'author' ? 'Сөз авторын тап' : 'Сөйлемді жалғастыр', date: today, score, xp }); progress.completed = progress.completed.slice(0, 200); delete user.activeWordGames[type]; await saveUsers(); return json(res, 201, { saved: true, progress, score, xp });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/google') {
      const body = await readBody(req);
      const identity = await verifiedGoogleUser(body.credential);
      const existing = userDb.users[identity.sub];
      const emailOwner = userByEmail(identity.email);
      if (emailOwner && emailOwner.sub !== identity.sub) return json(res, 409, { message: 'Бұл Gmail басқа аккаунтпен байланысқан. Кіру үшін бұрын байланыстырған Google аккаунтын қолданыңыз.' });
      return json(res, 200, { status: existing ? 'registered' : 'new', email: identity.email });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/register') {
      const body = await readBody(req);
      const identity = await verifiedGoogleUser(body.credential);
      if (userDb.users[identity.sub] || userByEmail(identity.email)) return json(res, 409, { message: 'Бұл Gmail бұрын тіркелген. Кіру бөліміне өтіңіз.' });
      if (!passwordIsValid(body.password)) return json(res, 400, { message: 'Пароль кемінде 8 таңбадан тұруы керек.' });
      if (body.password !== body.passwordConfirm) return json(res, 400, { message: 'Екі пароль бірдей емес.' });
      const profile = parseProfile(body.profile);
      const user = { sub: identity.sub, email: identity.email, profile, passwordHash: await hashPassword(body.password), createdAt: new Date().toISOString() };
      if (userDb.users[identity.sub] || userByEmail(identity.email)) return json(res, 409, { message: 'Бұл Gmail бұрын тіркелген. Кіру бөліміне өтіңіз.' });
      userDb.users[identity.sub] = user;
      await saveUsers();
      return json(res, 201, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(SESSION_MS / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const ip = req.socket.remoteAddress || 'unknown';
      if (loginRateLimited(ip)) return json(res, 429, { message: 'Кіру әрекеті көп болды. 15 минуттан кейін қайталап көріңіз.' });
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = body.password;
      const user = userByEmail(email);
      if (!user || typeof password !== 'string' || !await passwordMatches(password, user.passwordHash)) {
        failedLogin(ip);
        return json(res, 401, { message: 'Gmail немесе пароль қате.' });
      }
      loginAttempts.delete(ip);
      return json(res, 200, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(SESSION_MS / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/reset-password') {
      const body = await readBody(req);
      const identity = await verifiedGoogleUser(body.credential);
      const user = userDb.users[identity.sub];
      if (!user) return json(res, 404, { message: 'Бұл Gmail сайтта тіркелмеген. Алдымен тіркеліңіз.' });
      if (!passwordIsValid(body.password)) return json(res, 400, { message: 'Пароль кемінде 8 таңбадан тұруы керек.' });
      if (body.password !== body.passwordConfirm) return json(res, 400, { message: 'Екі пароль бірдей емес.' });
      user.passwordHash = await hashPassword(body.password);
      await saveUsers();
      return json(res, 200, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(SESSION_MS / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': cookieOptions('', 0) });
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url.pathname);
    return json(res, 404, { message: 'API жолы табылмады.' });
  } catch (error) {
    console.error(error.message);
    return json(res, error.status || 500, { message: error.status ? error.message : 'Сервер қатесі. Логты тексеріңіз.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Шешен сөз сервері: http://${HOST}:${PORT}`);
  if (!GOOGLE_CLIENT_ID) console.log('Google кіруі бапталмаған: backend/.env ішіне GOOGLE_CLIENT_ID енгізіңіз.');
  if (COOKIE_SECRET.length < 32) console.warn('COOKIE_SECRET кемінде 32 таңба болуы керек; кіру сессиясы жұмыс істемейді.');
});


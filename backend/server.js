import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rename, unlink, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createGzip } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt, createHmac, timingSafeEqual, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import pg from 'pg';
import { generateAI, generateAIStream, aiProviderStatus, isAboutSelf, SELF_ANSWER, EFFORT_LEVELS, appendSources } from './ai-service.js';
import { buildIndex, buildDocuments, buildContext } from './src/services/rag-service.js';
import * as aiCache from './src/services/ai-cache.js';
import {
  publicPerson, publicQuote, paginate, applyReferral, createTelegramCode,
  dailyWord, createFeedback, REFERRAL_XP
} from './src/services/growth-service.js';
import { consumeChatLinkCode, linkTelegramAccount, pruneChatLinkCodes } from './src/services/telegram-link.js';
import { moderate, offTopic, BLOCK_MESSAGE, OFF_TOPIC_MESSAGE } from './src/services/moderation.js';
import { HttpError, text, integer, oneOf, id as validateId, email as validateEmail, array as validateArray } from './validation.js';
import { log, errorInfo, appendAudit, readAudit, captureException, initSentry } from './logger.js';
import {
  ensureLearning, addToReview, recordReviewResult, dueReviewItems, reviewSummary,
  markFlashcard, flashcardSummary, analyzeDiagnostic, saveDiagnostic, recommendations,
  buildGraph, buildTimeline, buildRegions
} from './src/services/learning-service.js';
import { nextReview } from './src/services/review-service.js';
import { awardBadges, badgeStatus } from './src/services/badge-service.js';
import {
  ROLES as CLASS_ROLES, ASSIGNMENT_KINDS, roleOf, createClass, classByCode, addMember, removeMember,
  classRoster, createAssignment, setAssignmentStatus, assignmentReport, rosterCsv,
  classWeakTopics, teacherClasses
} from './src/services/class-service.js';
import { createRoom, getRoom, joinRoom, startRoom, submitAnswer, roomState, subscribe } from './src/services/duel-service.js';
import { randomBytes as randomToken } from 'node:crypto';
import { grantXp } from './src/models/progress.js';
import { isoWeek } from './src/models/user.js';
import { validateEnv } from './src/config/env.js';
import { createTelegramApi, isValidBotToken } from './src/services/telegram-api.js';
import { createTelegramBot, createBotState, sendDailyWord, sendDailyReminder, BOT_SCHEDULE } from './src/services/telegram-service.js';

const { Pool } = pg;

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(ROOT, '../frontend');
// Тесттер мен жергілікті тәжірибе үшін деректер бумасын ауыстыруға болады
// (SHESHEN_DATA_DIR). Бұл нақты users.json-ды кездейсоқ өзгертуден қорғайды.
const DATA_DIR = process.env.SHESHEN_DATA_DIR ? path.resolve(process.env.SHESHEN_DATA_DIR) : path.join(ROOT, 'data');
const CONTENT_DIR = path.join(ROOT, 'content');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const scrypt = promisify(scryptCallback);

// Орта айнымалыларының файлы. Тесттер мен жергілікті тәжірибе үшін
// SHESHEN_ENV_FILE арқылы басқа жолды көрсетуге болады.
const ENV_FILE = process.env.SHESHEN_ENV_FILE || path.join(ROOT, '.env');

async function loadEnv() {
  try {
    const contents = (await readFile(ENV_FILE, 'utf8')).replace(/^\uFEFF/, '');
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
let debateCases = JSON.parse(await readFile(path.join(CONTENT_DIR, 'debate-cases.json'), 'utf8'));
// Фаза 3+: тұлғалар каталогы, байланыс графы, жетістік белгілері.
let peopleCatalog = JSON.parse(await readFile(path.join(CONTENT_DIR, 'people.json'), 'utf8'));
let relationsData = JSON.parse(await readFile(path.join(CONTENT_DIR, 'relations.json'), 'utf8'));
let badgesCatalog = JSON.parse(await readFile(path.join(CONTENT_DIR, 'badges.json'), 'utf8'));

// Шешендік жарыс тақырыптары (апталық).
const CONTEST_TOPICS = [
  'Билік және әділдік: қайсысы маңыздырақ?',
  'Шешендік сөз бүгінгі заманда қажет пе?',
  'Ата дәстүрі мен жеке таңдау: тепе-теңдік қалай табылады?',
  'Білім — қару ма, әлде жауапкершілік пе?',
  'Ел бірлігі неде басталады?',
  'Сөз күші: айту оңай, тыңдау қиын ба?',
  'Тәуекел мен парасат: жастық шақта қалай шешім қабылдау керек?'
];

// Флэшкарталар үшін негізгі шешендік терминдер (жұп: алды / арты).
const FLASHCARD_TERMS = [
  ['Шешендік', 'Ойды дәл, әсерлі және көркем жеткізу өнері.'],
  ['Би', 'Дау-жанжалды әділ шешетін, ел басқаруға қатысатын тұлға.'],
  ['Жырау', 'Толғау айтып, ханға ақыл-кеңес беретін ақын-жыршы.'],
  ['Толғау', 'Жыраудың өмір, ел, заман туралы философиялық жыры.'],
  ['Жеті жарғы', 'Тәуке хан тұсында қабылданған деп есептелетін заңдар жиынтығы.'],
  ['Үш би', 'Төле би, Қазыбек би және Әйтеке би.'],
  ['Айтыс', 'Екі ақынның сөз жарыстыратын өнері.'],
  ['Мақал', 'Халық даналығын қысқа, тиянақты жеткізетін сөз.'],
  ['Шешен', 'Сөзге шебер, тапқыр, дәлелді сөйлейтін адам.'],
  ['Белгілі сөз', 'Халық жадында сақталған тапқыр әрі мағыналы қанатты сөз.'],
  ['Жерұйық', 'Асан қайғы іздеген, халқына жайлы деген жер туралы ұғым.'],
  ['Сырым батыр', 'Сырым Датұлы — XVIII ғасырдағы халық қозғалысының жетекшісі.']
];

/**
 * Диагностикалық тест сұрақтары: 5 тақырыптан 2-ден = 10 сұрақ.
 * Бұл сұрақтар өзгертілмейді, кездейсоқ таңдалмайды — сондықтан
 * нәтижені салыстыруға болады.
 */
// Фаза 6.1: RAG индексі — 50 тұлға, дау кейстері және шешендік терминдер.
// Сыртқы векторлық дерекқор жоқ: BM25 лексикалық іздеуі жеткілікті.
const ragIndex = buildIndex(buildDocuments({
  people: peopleCatalog,
  cases: debateCases,
  quotes: [],
  glossary: FLASHCARD_TERMS.map(([term, definition]) => ({ term, definition }))
}));
function buildDiagnosticQuestions() {
  return [
    { id: 'diag-1', topic: 'билер', prompt: 'Тәуке хан тұсындағы «Үш бидің» бірі кім?', options: [{ id: 'a', label: 'Төле би' }, { id: 'b', label: 'Асан қайғы' }, { id: 'c', label: 'Шалкиіз' }, { id: 'd', label: 'Бұқар жырау' }], answer: 'a' },
    { id: 'diag-2', topic: 'билер', prompt: '«Жеті жарғы» қай ханның атымен байланысты?', options: [{ id: 'a', label: 'Абылай хан' }, { id: 'b', label: 'Тәуке хан' }, { id: 'c', label: 'Жәнібек хан' }, { id: 'd', label: 'Кенесары' }], answer: 'b' },
    { id: 'diag-3', topic: 'жыраулар', prompt: 'Жерұйықты іздеген жырау кім?', options: [{ id: 'a', label: 'Қазтуған' }, { id: 'b', label: 'Махамбет' }, { id: 'c', label: 'Асан қайғы' }, { id: 'd', label: 'Үмбетей' }], answer: 'c' },
    { id: 'diag-4', topic: 'жыраулар', prompt: 'Махамбет Өтемісұлы қай көтеріліспен байланысты?', options: [{ id: 'a', label: 'Бөкей ордасы' }, { id: 'b', label: 'Исатай-Махамбет' }, { id: 'c', label: 'Кенесары' }, { id: 'd', label: 'Жоламан' }], answer: 'b' },
    { id: 'diag-5', topic: 'тарих', prompt: 'Шешендік сөз қай ғасырларда ерекше өркендеді?', options: [{ id: 'a', label: 'X–XII ғасыр' }, { id: 'b', label: 'XV–XVIII ғасыр' }, { id: 'c', label: 'XIX–XX ғасыр' }, { id: 'd', label: 'XXI ғасыр' }], answer: 'b' },
    { id: 'diag-6', topic: 'тарих', prompt: 'Ноғай Ордасымен байланысты жырау кім?', options: [{ id: 'a', label: 'Шалкиіз' }, { id: 'b', label: 'Бұқар' }, { id: 'c', label: 'Үмбетей' }, { id: 'd', label: 'Жиембет' }], answer: 'a' },
    { id: 'diag-7', topic: 'түрлері', prompt: 'Жыраудың өмір мен заман туралы жыры қалай аталады?', options: [{ id: 'a', label: 'Айтыс' }, { id: 'b', label: 'Толғау' }, { id: 'c', label: 'Мақал' }, { id: 'd', label: 'Жұмбақ' }], answer: 'b' },
    { id: 'diag-8', topic: 'түрлері', prompt: 'Екі ақынның сөз жарыстыруы қалай аталады?', options: [{ id: 'a', label: 'Айтыс' }, { id: 'b', label: 'Толғау' }, { id: 'c', label: 'Шешендік сөз' }, { id: 'd', label: 'Дау' }], answer: 'a' },
    { id: 'diag-9', topic: 'дау', prompt: 'Би дау-жанжалды шешкенде ең басты нені ұстанған?', options: [{ id: 'a', label: 'Күш' }, { id: 'b', label: 'Әділдік пен дәлел' }, { id: 'c', label: 'Жастық' }, { id: 'd', label: 'Байлық' }], answer: 'b' },
    { id: 'diag-10', topic: 'дау', prompt: 'Дау кейсін шешкенде ең дұрыс тәсіл қандай?', options: [{ id: 'a', label: 'Біржақты жақтау' }, { id: 'b', label: 'Екі жақты тыңдап, дәлелге сүйену' }, { id: 'c', label: 'Дауды қалдырып кету' }, { id: 'd', label: 'Билікке тапсыру' }], answer: 'b' }
  ];
}
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const loginAttempts = new Map();
const aiAttempts = new Map();
const emailAttempts = new Map();
const buckets = new Map();
const AI_TASKS = new Set(['chat', 'coach', 'debate', 'essay', 'explain', 'argument']);
const COOKIE_SECURE = env.COOKIE_SECURE !== 'false';
const TRUST_PROXY = env.TRUST_PROXY !== 'false';
const APP_VERSION = env.APP_VERSION || '2.0.0';
const NODE_ENV = env.NODE_ENV || 'development';
initSentry(env.SENTRY_DSN || '');

// Real client IP. Behind Render's proxy remoteAddress is the proxy itself, so use X-Forwarded-For.
function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded.slice(0, 64);
  }
  return req.socket.remoteAddress || 'unknown';
}

// Generic fixed-window limiter: returns true when the caller is over the limit.
function limited(bucket, key, max, windowMs) {
  const id = `${bucket}:${key}`;
  const now = Date.now();
  const record = buckets.get(id);
  if (!record || record.until < now) { buckets.set(id, { count: 1, until: now + windowMs }); return false; }
  record.count += 1;
  return record.count > max;
}

// Drop expired limiter records so the maps cannot grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
  for (const [k, v] of loginAttempts) if (v.until < now) loginAttempts.delete(k);
  for (const [k, v] of emailAttempts) if (v.until < now) emailAttempts.delete(k);
  for (const [k, v] of aiAttempts) if (!v.some(t => now - t < 60000)) aiAttempts.delete(k);
}, 5 * 60 * 1000).unref();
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

// Өндірісте (Render) дерекқор міндетті: уақытша файлдық жүйеге үнсіз ауысу
// деректерді жоғалтады. Бірақ қате хабарламасы нақты не жетіспейтінін айтуы керек.
if (!pool && (env.RENDER === 'true' || env.RENDER_EXTERNAL_URL)) {
  const report = validateEnv(env, { production: true });
  const keys = [...report.missing, ...report.invalid.map(item => item.key)];
  console.error('');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('  СЕРВЕР ІСКЕ ҚОСЫЛМАДЫ: қажетті орта айнымалылары жоқ');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('');
  console.error('  Render-де .env файлы оқылмайды. Мәндерді Render Dashboard-тан');
  console.error('  қосу керек: Service → Environment → Add Environment Variable');
  console.error('');
  for (const key of keys) console.error(`    • ${key}`);
  for (const item of report.invalid) console.error(`    ✗ ${item.key}: ${item.reason}`);
  console.error('');
  console.error('  Мәндердің толық тізімі: backend/.env.example');
  console.error('  Нұсқаулық: backend/README-NEON.md (3-бөлім)');
  console.error('');
  console.error('════════════════════════════════════════════════════════════════');
  process.exit(1);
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

// ══ Telegram бот ═══════════════════════════════════════════════════════════
// Токен тек env-де. Бос болса бот өшірулі тұрады, қалған сайт қалыпты
// жұмыс істейді (кіру мен ойындарға қатысы жоқ).
//
// Маршруттау: Telegram вебхугі де, `telegram-bot.js` релесі де БІР жолға
// (`POST /api/telegram/webhook`) келеді — сол себепті барлық күй серверде
// болады және екі режимді ауыстыру деректі бұзбайды.
const TELEGRAM_TOKEN = String(env.TELEGRAM_BOT_TOKEN || '').trim();
const TELEGRAM_CONFIGURED = Boolean(TELEGRAM_TOKEN) && isValidBotToken(TELEGRAM_TOKEN);
// TELEGRAM_API_ORIGIN — тек тесттер мен жергілікті Bot API эмуляторы үшін.
// Өндірісте бос қалады (әдепкі: https://api.telegram.org).
const TELEGRAM_API_ORIGIN = /^https?:\/\//i.test(String(env.TELEGRAM_API_ORIGIN || ''))
  ? String(env.TELEGRAM_API_ORIGIN).replace(/\/+$/, '')
  : undefined;
const telegramApi = createTelegramApi({
  token: TELEGRAM_CONFIGURED ? TELEGRAM_TOKEN : '',
  ...(TELEGRAM_API_ORIGIN ? { origin: TELEGRAM_API_ORIGIN } : {})
});
let telegramBot = null;

function telegramSiteUrl() {
  return String(env.PUBLIC_ORIGIN || env.SITE_URL || 'https://zhaik.xyz').replace(/\/+$/, '');
}

let quotesCatalog = [];
try {
  quotesCatalog = JSON.parse(await readFile(path.join(CONTENT_DIR, 'quotes.json'), 'utf8'));
} catch { quotesCatalog = []; }

/** Күн сөзі (жоспарлаушы да, команда да бір функцияны қолданады). */
function telegramDailyWord(day) {
  // dailyWord() growth-service-тен импортталған (күнге тұрақты таңдау).
  return { day, word: dailyWord(quotesCatalog, day) };
}

function buildTelegramBot() {
  if (!TELEGRAM_CONFIGURED) return null;
  return createTelegramBot({
    api: telegramApi,
    userDb,
    saveUsers,
    content: {
      quotes: quotesCatalog,
      gameQuestions,
      gameAnswers,
      wordGames,
      debateCases,
      people: peopleCatalog
    },
    ai: {
      ready: () => aiProviderStatus().length > 0,
      ask: async prompt => (await generateAI(prompt, 'chat', [], 'medium')).answer,
      moderate,
      isAboutSelf,
      selfAnswer: SELF_ANSWER,
      blockMessage: BLOCK_MESSAGE
    },
    today: todayInKazakhstan,
    siteUrl: telegramSiteUrl(),
    log,
    state: createBotState()
  });
}
telegramBot = buildTelegramBot();

// app_state кілт-мәні қоймасына жалпы қатынас (аудит-лог, контент және т.б.).
// Жадтағы дерекқор режимінде (DATABASE_URL жоқ) сол файлға қосымша кілттер
// жазылады, сондықтан аудит тесті JSON fallback-та да жұмыс істейді.
const stateStore = {
  async get(key) {
    if (pool) {
      const result = await pool.query('SELECT state_value FROM app_state WHERE state_key = $1', [key]);
      return result.rows.length ? result.rows[0].state_value : null;
    }
    const all = await readLocalState();
    return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
  },
  async set(key, value) {
    if (pool) {
      await pool.query(
        `INSERT INTO app_state (state_key, state_value, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (state_key) DO UPDATE SET state_value = EXCLUDED.state_value, updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
      return;
    }
    const all = await readLocalState();
    all[key] = value;
    await writeLocalState(all);
  }
};

async function readLocalState() {
  try {
    const raw = await readFile(USERS_FILE, 'utf8');
    if (!raw.trim()) return { users: {} };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { users: {} };
  } catch (error) {
    if (error.code === 'ENOENT') return { users: {} };
    throw error;
  }
}

async function writeLocalState(state) {
  const temp = `${USERS_FILE}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(state), { mode: 0o600 });
    await rename(temp, USERS_FILE);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

// Аккаунт жойылғанда оған қатысты БАРЛЫҚ жеке деректерді тазалайды.
// (Миграциядан кейін мұнда нормаланған кестелерге де қатысты өшіру қосылады.)
function deleteAccountData(sub) {
  const account = userDb.users[sub];
  if (!account) return;
  // Шақырған адамдардың 'referredBy' сілтемесін үземіз (олардың XP-і қалады).
  for (const other of Object.values(userDb.users)) {
    if (other.referredBy === sub) delete other.referredBy;
  }
  // Метрика мен глобалды кэштерде жеке дерек жоқ, сол қалпы қалады.
  delete userDb.users[sub];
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

// CSP. `script-src`-те 'unsafe-inline' ЖОҚ: барлық inline скрипт
// frontend/scripts/auth-guard.js файлына шығарылды, тұлға беттерінің кіру
// қорғанысы алынып тасталды, dialog жабуы data-атрибутқа көшті.
// `style-src`-те 'unsafe-inline' ӘЗІРШЕ ҚАЛАДЫ: script.js прогресс жолағын
// innerHTML ішінде style="width:…" арқылы салады. Оны атрибутсыз жасау бөлек
// жұмыс, ол кезде бұл директива да қатайтылады.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://accounts.google.com",
  "frame-src https://accounts.google.com https://www.youtube-nocookie.com",
  "media-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');
const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // microphone=() болса дауыспен жаттығу (Фаза 6) істемейді; getDisplayMedia
  // маркері self-origin-ға рұқсат береді. Камера мен геолокация өшірулі.
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self), display-capture=()',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // same-origin-allow-popups: Google кіру терезесі (popup) жабылып қалмауы үшін.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  ...(COOKIE_SECURE ? { 'Strict-Transport-Security': 'max-age=15552000; includeSubDomains' } : {})
};

function json(res, status, body, extraHeaders = {}) {
  // 204/304 денесі болмайды: HTTP протоколы бойынша body жіберуге болмайды.
  if (status === 204 || status === 304) {
    res.writeHead(status, { 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extraHeaders });
    return res.end();
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...SECURITY_HEADERS, ...extraHeaders });
  res.end(JSON.stringify(body));
}

// Бірыңғай қате жауабы: { message, code?, field? }.
// `message` әрқашан бар — ескі фронтенд код өзгеріссіз жұмыс істейді.
function fail(res, status, message, extra = {}) {
  return json(res, status, { message, ...extra });
}

// HttpError-ды бірыңғай форматқа айналдырады.
function sendError(res, error) {
  const status = Number(error?.status) || 500;
  const payload = { message: status === 500 ? 'Сервер қатесі. Логты тексеріңіз.' : String(error.message || 'Қате.') };
  if (error?.code) payload.code = error.code;
  if (error?.field) payload.field = error.field;
  return json(res, status, payload);
}

async function readBody(req) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  // JSON күтiлетiн жерде HTML/плейнтекст қабылдамау — CSRF және қате клиенттерден қорғаныс.
  if (type && !type.includes('application/json') && !type.includes('text/plain')) {
    throw new HttpError(415, 'Сұрау денесі JSON болуы керек.', { code: 'content_type' });
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 5 * 1024 * 1024) throw new HttpError(413, 'Сұрау тым үлкен (5 MB шегі).', { code: 'too_large' });
  }
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch { throw new HttpError(400, 'Сұрау пішімі қате.', { code: 'json' }); }
}

// CSRF-қа қосымша қабат: SameSite=Lax-тан басқа, әрекетті сұраулардың
// Origin-ын тексереміз. Origin болмаса (curl, серверлік клиент) — рұқсат.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const allowed = new URL(env.PUBLIC_ORIGIN || `http://${req.headers.host || 'localhost'}`).origin;
    return new URL(origin).origin === allowed;
  } catch { return false; }
}

function sign(payload) { return createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url'); }
function sessionFor(user) {
  const payload = Buffer.from(JSON.stringify({ sub: user.sub, email: user.email, exp: Date.now() + SESSION_MS, v: user.sessionVersion || 0 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
function cookieOptions(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`;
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
    if (!user || session.exp < Date.now() || (session.v || 0) !== (user.sessionVersion || 0)) return null;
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
function refCodeFor(user) {
  if (!user.refCode) user.refCode = randomBytes(4).toString('hex').toUpperCase();
  return user.refCode;
}
// Қарапайым аналитика: күніне бет ашулар саны (жеке дерек сақталмайды).
let metricsTimer = null;
function trackPageView(page) {
  const day = todayInKazakhstan();
  userDb.metrics ||= {};
  userDb.metrics[day] ||= {};
  userDb.metrics[day][page] = (Number(userDb.metrics[day][page]) || 0) + 1;
  if (!metricsTimer) {
    metricsTimer = setTimeout(async () => {
      metricsTimer = null;
      try { await saveUsers(); } catch { /* келесі сәтте қайта жазылады */ }
    }, 60000);
    if (typeof metricsTimer.unref === 'function') metricsTimer.unref();
  }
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
// Апталық тапсырма: негізгі квиз + екі шағын ойын 80%+ орындалса — 100 XP (аптасына бір рет).
function applyWeeklyChallenge(progress, today) {
  const week = weekStartInKazakhstan(today);
  const key = `weekly:${week}`;
  progress.done ||= {};
  progress.completed ||= [];
  if (progress.done[key]) return 0;
  const kinds = new Set(
    progress.completed
      .filter(item => typeof item.date === 'string' && item.date >= week && Number(item.score) >= 8)
      .map(item => item.kind)
  );
  if (!(kinds.has('quiz') && kinds.has('author') && kinds.has('continuation'))) return 0;
  progress.done[key] = today;
  progress.xp = (Number(progress.xp) || 0) + 100;
  progress.completed.unshift({ id: key, kind: 'weekly', title: 'Апталық тапсырма: 3 ойын 80%+', date: today, score: 3, xp: 100 });
  progress.completed = progress.completed.slice(0, 200);
  return 100;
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

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest', '.txt']);

// Тұлға профильдері (frontend/tulgalar/<slug>/index.html) кірусіз ашылады.
// Себебі: олар таза оқу контенті, іздеу жүйесі мен әлеуметтік сілтемелер үшін
// индекстелуі керек (sitemap.xml осы беттерді жариялайды), жеке дерек жоқ.
// Қалған барлық HTML бет кіруді талап етеді.
const PUBLIC_HTML = new Set(['/login.html', '/offline.html']);
const PUBLIC_HTML_PREFIX = '/tulgalar/';
function isPublicHtml(lower) {
  return PUBLIC_HTML.has(lower) || (lower.startsWith(PUBLIC_HTML_PREFIX) && lower.endsWith('/index.html'));
}

async function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname); }
  catch { return json(res, 400, { message: 'Сұраудың адресі жарамсыз.' }); }
  if (decoded.includes('\0') || decoded.includes('\\')) return json(res, 400, { message: 'Сұраудың адресі жарамсыз.' });
  const lower = decoded.toLowerCase();
  const user = getSession(req);
  if (lower === '/admin.html' && !user) {
    res.writeHead(302, { Location: '/login.html', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (lower === '/admin.html' && !isAdmin(user)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...SECURITY_HEADERS });
    return res.end('Әкімші рұқсаты қажет.');
  }
  if (lower.endsWith('.html') && !isPublicHtml(lower) && !user) {
    res.writeHead(302, { Location: '/login.html', 'Cache-Control': 'no-store' });
    return res.end();
  }
  const target = path.resolve(FRONTEND, `.${decoded}`);
  if (target !== FRONTEND && !target.startsWith(`${FRONTEND}${path.sep}`)) return json(res, 403, { message: 'Қолжетімсіз жол.' });
  try {
    const info = await stat(target);
    if (!info.isFile()) return json(res, 404, { message: 'Бет табылмады.' });
    const ext = path.extname(target).toLowerCase();
    const isHtml = ext === '.html';
    const headers = {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      ...SECURITY_HEADERS,
      // HTML depends on the login session -> never cache. Static assets: revalidate with ETag.
      'Cache-Control': isHtml ? 'no-store' : 'public, max-age=300, must-revalidate',
      'Last-Modified': info.mtime.toUTCString(),
      Vary: 'Accept-Encoding'
    };
    if (!isHtml) {
      const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
      headers.ETag = etag;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    }
    const gzip = COMPRESSIBLE.has(ext) && info.size > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    if (gzip) headers['Content-Encoding'] = 'gzip';
    else headers['Content-Length'] = info.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(target);
    stream.on('error', () => res.destroy());
    if (gzip) stream.pipe(createGzip({ level: 6 })).pipe(res); else stream.pipe(res);
  } catch (error) {
    if (!res.headersSent) json(res, 404, { message: 'Бет табылмады.' }); else res.destroy();
  }
}

process.on('unhandledRejection', error => console.error('[unhandledRejection]', error?.message || error));
process.on('uncaughtException', error => console.error('[uncaughtException]', error?.message || error));

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // Барлық өзгерту сұраулары үшін Origin тексерісі (CSRF қосымша қабаты).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameOrigin(req)) {
      return fail(res, 403, 'Сұраудың көзі рұқсат етілмеген.', { code: 'origin' });
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      // Кеңейтілген health: дерекқор, нұсқа, AI провайдері, uptime.
      // Толық мәлімет тек әкімшіге; қарапайым жауап барлығына.
      const started = Date.now();
      let dbStatus = pool ? 'disconnected' : 'local-file';
      let dbLatency = null;
      if (pool) {
        try { await pool.query('SELECT 1'); dbStatus = 'connected'; dbLatency = Date.now() - started; }
        catch (error) { log.error('health.db', { error: errorInfo(error) }); }
      }
      const user = getSession(req);
      const body = {
        ok: dbStatus !== 'disconnected',
        version: APP_VERSION,
        environment: NODE_ENV,
        database: dbStatus,
        uptime: Math.round(process.uptime())
      };
      if (isAdmin(user)) {
        body.detail = {
          dbLatencyMs: dbLatency,
          aiProviders: aiProviderStatus().map(item => item.name),
          accounts: Object.keys(userDb.users || {}).length,
          memoryMb: Math.round(process.memoryUsage().rss / 1048576),
          node: process.version
        };
      }
      return json(res, body.ok ? 200 : 503, body);
    }
    // ══ ФАЗА 8: Өсу ═══════════════════════════════════════════════════════

    // ── Ашық оқу API (кірусіз, rate limit-пен) ───────────────────────────
    if (req.method === 'GET' && url.pathname.startsWith('/api/public/')) {
      const publicIp = clientIp(req);
      if (limited('public-api', publicIp, 60, 60 * 1000)) {
        return json(res, 429, { message: 'Сұрау шегі асып кетті: минутына 60 сұрау.' }, { 'Retry-After': '60' });
      }
      const page = integer(url.searchParams.get('page'), { field: 'page', min: 1, max: 1000, fallback: 1 });
      const pageSize = integer(url.searchParams.get('pageSize'), { field: 'pageSize', min: 1, max: 100, fallback: 20 });
      const query = text(url.searchParams.get('q') || '', { field: 'q', max: 80 });

      if (url.pathname === '/api/public/people') {
        let list = peopleCatalog.map(publicPerson);
        if (query) {
          const needle = query.toLowerCase();
          list = list.filter(person =>
            (person.name + ' ' + person.role + ' ' + person.region + ' ' + person.blurb).toLowerCase().includes(needle));
        }
        const result = paginate(list, { page, pageSize });
        return json(res, 200, {
          ...result,
          license: 'Оқу мақсатында еркін пайдалануға болады, дереккөзге сілтеме қажет.',
          source: 'Шешен сөз — zhaik.xyz'
        }, { 'Cache-Control': 'public, max-age=300' });
      }
      if (url.pathname === '/api/public/quotes') {
        let quotes = [];
        try {
          const raw = await readFile(path.join(CONTENT_DIR, 'quotes.json'), 'utf8');
          quotes = JSON.parse(raw).map(publicQuote);
        } catch { quotes = []; }
        if (query) {
          const needle = query.toLowerCase();
          quotes = quotes.filter(quote => (quote.text + ' ' + quote.author).toLowerCase().includes(needle));
        }
        const result = paginate(quotes, { page, pageSize });
        return json(res, 200, {
          ...result,
          license: 'Оқу мақсатында еркін пайдалануға болады, дереккөзге сілтеме қажет.',
          source: 'Шешен сөз — zhaik.xyz'
        }, { 'Cache-Control': 'public, max-age=300' });
      }
      if (url.pathname === '/api/public/daily') {
        const day = todayInKazakhstan();
        let quotes = [];
        try { quotes = JSON.parse(await readFile(path.join(CONTENT_DIR, 'quotes.json'), 'utf8')); } catch { quotes = []; }
        const word = dailyWord(quotes, day);
        return json(res, 200, { date: day, word: word ? publicQuote(word) : null }, { 'Cache-Control': 'public, max-age=600' });
      }
      return json(res, 404, { message: 'Ашық API жолы табылмады.' });
    }

    // ── Кері байланыс және қате туралы хабарлау ──────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/feedback') {
      const currentUser = getSession(req);
      const feedbackIp = clientIp(req);
      if (limited('feedback', feedbackIp, 5, 60 * 60 * 1000)) {
        return json(res, 429, { message: 'Тым көп хабарлама. Бір сағаттан кейін қайталап көріңіз.' });
      }
      const body = await readBody(req);
      const message = text(body.message, { field: 'Хабарлама', min: 10, max: 2000, required: true });
      const kind = oneOf(body.kind, ['general', 'bug', 'content', 'idea'], { field: 'kind', fallback: 'general' });
      const pagePath = text(body.page || '', { field: 'Бет', max: 120 });
      let userEmail = null;
      if (body.email) userEmail = validateEmail(body.email, { field: 'Email', required: false });
      const entry = createFeedback({
        userId: currentUser ? currentUser.sub : null,
        kind, message,
        email: userEmail,
        page: pagePath
      });
      userDb.feedback ||= [];
      userDb.feedback.unshift(entry);
      userDb.feedback = userDb.feedback.slice(0, 500);
      await saveUsers();
      log.info('feedback.received', { id: entry.id, kind });
      return json(res, 201, { saved: true, id: entry.id, message: 'Хабарламаңыз қабылданды. Рақмет!' });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/feedback') {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл бөлім тек әкімшіге арналған.' });
      const limit = integer(url.searchParams.get('limit'), { field: 'limit', min: 1, max: 200, fallback: 50 });
      const items = (userDb.feedback || []).slice(0, limit).map(item => ({
        id: item.id, kind: item.kind, message: item.message, page: item.page,
        createdAt: item.createdAt,
        hasEmail: Boolean(item.email)
      }));
      return json(res, 200, { feedback: items, total: (userDb.feedback || []).length });
    }

    // ── Шақыру статистикасы ──────────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/referrals') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Шақыру үшін жүйеге кіріңіз.' });
      const log = Array.isArray(user.referralLog) ? user.referralLog : [];
      const today = todayInKazakhstan();
      const invited = Object.values(userDb.users).filter(account => account.referredBy === user.sub);
      return json(res, 200, {
        refCode: user.refCode || null,
        inviteLink: user.refCode ? (env.PUBLIC_ORIGIN || '') + '/login.html?ref=' + encodeURIComponent(user.refCode) : null,
        xpPerInvite: REFERRAL_XP,
        todayCount: log.filter(item => item.date === today).length,
        dailyCap: 5,
        totalInvited: invited.length,
        earnedXp: log.length * REFERRAL_XP,
        invitedNames: invited.slice(0, 20).map(account => (account.profile && account.profile.name) || 'Оқушы')
      });
    }

    // ── Telegram: байланыстыру кодын алу ─────────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/auth/telegram/link') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Telegram-ды байланыстыру үшін жүйеге кіріңіз.' });
      if (!TELEGRAM_CONFIGURED) {
        return json(res, 503, { message: 'Telegram боты бапталмаған. TELEGRAM_BOT_TOKEN орта айнымалысы қажет.', configured: false });
      }
      const code = createTelegramCode(user.sub);
      userDb.telegramCodes ||= {};
      const now = Date.now();
      for (const [key, value] of Object.entries(userDb.telegramCodes)) {
        if (value.expiresAt < now) delete userDb.telegramCodes[key];
      }
      // Шексіз өсуге жол бермейміз: бір қолданушының алдыңғы кодтары қалады,
      // бірақ жалпы сан 500-ден аспайды (ең ескілері өшеді).
      const issued = Object.entries(userDb.telegramCodes);
      if (issued.length > 500) {
        issued.sort((a, b) => Number(a[1].createdAt) - Number(b[1].createdAt));
        for (const [key] of issued.slice(0, issued.length - 500)) delete userDb.telegramCodes[key];
      }
      pruneChatLinkCodes(userDb, { now });
      userDb.telegramCodes[code.code] = code;
      await saveUsers();
      const botName = env.TELEGRAM_BOT_USERNAME || 'sheshen_soz_bot';
      return json(res, 201, {
        code: code.code,
        expiresAt: code.expiresAt,
        botUrl: 'https://t.me/' + botName + '?start=' + code.code,
        message: 'Кодты Telegram ботқа жіберіңіз: 15 минут ішінде жарамды.'
      });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/telegram') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүйеге кіріңіз.' });
      const link = (userDb.telegramLinks || {})[user.sub] || null;
      return json(res, 200, {
        configured: TELEGRAM_CONFIGURED,
        linked: Boolean(link),
        username: link ? link.username : null,
        dailyWord: link ? link.dailyWord !== false : true,
        reminders: link ? link.reminders !== false : true,
        botUsername: env.TELEGRAM_BOT_USERNAME || 'sheshen_soz_bot'
      });
    }
    // ── Telegram: бот берген кодты сайттан растау (бір қадам) ────────────
    // Ботта `/link` → бот чатқа код жібереді → қолданушы оны осында енгізеді.
    // Екі жақты растау сақталады: кодты тек сол чаттағы адам көреді.
    if (req.method === 'POST' && url.pathname === '/api/auth/telegram/claim') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Байланыстыру үшін жүйеге кіріңіз.' });
      if (!TELEGRAM_CONFIGURED) {
        return json(res, 503, { message: 'Telegram боты бапталмаған. TELEGRAM_BOT_TOKEN орта айнымалысы қажет.', configured: false });
      }
      if (limited('telegram-claim', user.sub, 10, 15 * 60 * 1000)) {
        return json(res, 429, { message: 'Әрекет тым көп. 15 минуттан кейін қайталап көріңіз.' });
      }
      const body = await readBody(req);
      const result = consumeChatLinkCode(userDb, body.code);
      if (!result.ok) {
        const message = result.reason === 'expired'
          ? 'Кодтың уақыты өтті. Ботқа /link жіберіп, жаңа код алыңыз.'
          : result.reason === 'missing'
            ? 'Кодты енгізіңіз.'
            : 'Код табылмады. Ботқа /link жіберіп, жаңа код алыңыз.';
        await saveUsers();
        return json(res, result.reason === 'expired' ? 410 : 404, { message, code: result.reason });
      }
      // Қолданушы бұрын басқа чатқа байланысқан болса — ескі жазба осыныкі болып жаңарады.
      const previous = (userDb.telegramLinks || {})[user.sub];
      const link = linkTelegramAccount(userDb, {
        sub: user.sub,
        chatId: result.entry.chatId,
        username: result.entry.username,
        firstName: result.entry.firstName
      });
      await saveUsers();
      log.info('telegram.claimed', { sub: user.sub, chat: String(link.chatId), reconnected: Boolean(previous) });
      return json(res, 200, {
        linked: true,
        username: link.username || null,
        dailyWord: link.dailyWord !== false,
        reminders: link.reminders !== false,
        message: 'Байланыстырылды! Енді XP, күн қатары және жетістіктер осы аккаунтта есептеледі.'
      });
    }
    // Хабарлама баптаулары (күн сөзі / еске салу).
    if (req.method === 'PATCH' && url.pathname === '/api/auth/telegram') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүйеге кіріңіз.' });
      const link = (userDb.telegramLinks || {})[user.sub];
      if (!link) return json(res, 404, { message: 'Алдымен Telegram аккаунтын байланыстырыңыз.' });
      const body = await readBody(req);
      if (typeof body.dailyWord === 'boolean') link.dailyWord = body.dailyWord;
      if (typeof body.reminders === 'boolean') link.reminders = body.reminders;
      link.updatedAt = new Date().toISOString();
      await saveUsers();
      return json(res, 200, {
        saved: true,
        dailyWord: link.dailyWord !== false,
        reminders: link.reminders !== false
      });
    }
    if (req.method === 'DELETE' && url.pathname === '/api/auth/telegram') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүйеге кіріңіз.' });
      if ((userDb.telegramLinks || {})[user.sub]) {
        delete userDb.telegramLinks[user.sub];
        await saveUsers();
      }
      return json(res, 200, { unlinked: true });
    }

    // ── Telegram: вебхук (Telegram-ның өзі немесе telegram-bot.js релесі) ──
    // Қорғаныс: секрет тақырып + rate limit. Жауап әрқашан 200 — әйтпесе
    // Telegram сол update-ты қайта-қайта жібереді.
    if (req.method === 'POST' && url.pathname === '/api/telegram/webhook') {
      const secret = String(env.TELEGRAM_WEBHOOK_SECRET || '');
      const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (secret && provided !== secret) {
        log.warn('telegram.webhook.forbidden', { ip: clientIp(req) });
        return json(res, 403, { ok: false });
      }
      if (limited('telegram-webhook', clientIp(req), 600, 60 * 1000)) {
        return json(res, 200, { ok: true, skipped: 'rate_limited' });
      }
      if (!telegramBot) return json(res, 200, { ok: true, skipped: 'not_configured' });
      const update = await readBody(req);
      // Жауапты дереу қайтарамыз: Telegram 60 секундтан кейін қайта жібереді,
      // ал өңдеу (AI жауабы) ұзаққа созылуы мүмкін.
      json(res, 200, { ok: true });
      try {
        await telegramBot.handleUpdate(update);
      } catch (error) {
        log.error('telegram.update.failed', { error: errorInfo(error) });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/config') return json(res, 200, { googleClientId: GOOGLE_CLIENT_ID });
    if (req.method === 'GET' && url.pathname === '/api/ai/status') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'AI көмекшіні пайдалану үшін жүйеге кіріңіз.' });
      return json(res, 200, { ready: aiProviderStatus().length > 0 });
    }
    if (req.method === 'POST' && url.pathname === '/api/ai/chat') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'AI көмекшіні пайдалану үшін жүйеге кіріңіз.' });
      const now = Date.now();
      const key = user.sub;
      const recent = (aiAttempts.get(key) || []).filter(t => now - t < 60000);
      if (recent.length >= 8) return json(res, 429, { message: 'Бір минутта 8 сұрау шегі. Сәл күтіңіз.' });
      recent.push(now); aiAttempts.set(key, recent);
      const body = await readBody(req);
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const task = typeof body.task === 'string' && AI_TASKS.has(body.task) ? body.task : 'chat';
      const effort = typeof body.effort === 'string' && EFFORT_LEVELS.includes(body.effort) ? body.effort : 'medium';
      if (!prompt || prompt.length > 5000) return json(res, 400, { message: 'Сұрақ 1–5000 таңба аралығында болуы керек.' });
      // Short chat memory: last 8 turns, only user/assistant roles, each trimmed.
      const history = Array.isArray(body.history)
        ? body.history.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
            .slice(-8).map(m => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
        : [];
      const stream = body.stream === true;

      // Фаза 6.6: модерация — зиянды сұрауға түсінікті бас тарту.
      const verdict = moderate(prompt);
      if (verdict.blocked) {
        log.info('ai.moderated', { sub: user.sub, reason: verdict.reason });
        if (!stream) return json(res, 200, { answer: BLOCK_MESSAGE, effort, moderated: true });
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('data: ' + JSON.stringify({ delta: BLOCK_MESSAGE }) + '\n\n');
        res.write('data: ' + JSON.stringify({ done: true, effort, moderated: true }) + '\n\n');
        return res.end();
      }

      if (isAboutSelf(prompt)) {
        if (!stream) return json(res, 200, { answer: SELF_ANSWER });
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('data: ' + JSON.stringify({ delta: SELF_ANSWER }) + '\n\n');
        res.write('data: ' + JSON.stringify({ done: true, effort }) + '\n\n');
        return res.end();
      }

      // Фаза 6.1: RAG — сұраққа қатысты үзінділерді табамыз.
      const rag = buildContext(ragIndex, prompt, { limit: task === 'argument' ? 5 : 4 });
      // Фаза 6.4: кэш — тек жалпы, жеке емес сұрақтар үшін.
      const useCache = !stream && aiCache.cacheable(prompt, history);
      if (useCache) {
        const cached = aiCache.get(prompt, task, effort);
        if (cached) {
          log.debug('ai.cache.hit', { sub: user.sub });
          return json(res, 200, { answer: cached, effort, cached: true, sources: rag.sources });
        }
      }

      if (stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        try {
          const result = await generateAIStream(prompt, task, history, effort, delta => {
            res.write('data: ' + JSON.stringify({ delta }) + '\n\n');
          }, { context: rag.context });
          // Дереккөздерді бөлек оқиға ретінде жібереміз (клиент соңында қосады).
          if (rag.sources.length) res.write('data: ' + JSON.stringify({ sources: rag.sources }) + '\n\n');
          res.write('data: ' + JSON.stringify({ done: true, effort: result.effort }) + '\n\n');
        } catch (error) {
          res.write('data: ' + JSON.stringify({ error: error.message || 'Қате болды.' }) + '\n\n');
        }
        return res.end();
      }
      const result = await generateAI(prompt, task, history, effort, { context: rag.context });
      const answer = appendSources(result.answer, rag.sources);
      if (useCache) aiCache.set(prompt, task, effort, answer);
      return json(res, 200, {
        answer,
        effort: result.effort,
        sources: rag.sources,
        offTopic: offTopic(prompt) && !rag.sources.length ? OFF_TOPIC_MESSAGE : null
      });
    }

    // ── AI жауабы туралы шағым (Фаза 6.5) ────────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/ai/report') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Шағым жіберу үшін жүйеге кіріңіз.' });
      if (limited('ai-report', user.sub, 10, 60 * 60 * 1000)) return json(res, 429, { message: 'Тым көп шағым. Сәл күтіңіз.' });
      const body = await readBody(req);
      const message = text(body.message, { field: 'Шағым', min: 5, max: 1000, required: true });
      const answer = text(body.answer || '', { field: 'Жауап', max: 4000 });
      const prompt = text(body.prompt || '', { field: 'Сұрақ', max: 2000 });
      userDb.aiReports ||= [];
      const report = {
        id: randomToken(8).toString('hex'),
        userId: user.sub,
        message,
        answer: answer || null,
        prompt: prompt || null,
        resolved: false,
        createdAt: new Date().toISOString()
      };
      userDb.aiReports.unshift(report);
      userDb.aiReports = userDb.aiReports.slice(0, 500);
      await saveUsers();
      log.warn('ai.report', { id: report.id, sub: user.sub });
      return json(res, 201, { saved: true, id: report.id });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/ai-reports') {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл бөлім тек әкімшіге арналған.' });
      const resolved = url.searchParams.get('resolved');
      const items = (userDb.aiReports || [])
        .filter(item => (resolved === null ? true : resolved === 'true' ? item.resolved : !item.resolved))
        .slice(0, 100)
        .map(item => ({
          id: item.id,
          message: item.message,
          answer: item.answer,
          prompt: item.prompt,
          resolved: item.resolved,
          createdAt: item.createdAt,
          // Пайдаланушының email-і көрсетілмейді (жеке дерек минимизациясы).
          reporter: 'Оқушы'
        }));
      return json(res, 200, { reports: items, total: items.length });
    }
    if (req.method === 'PATCH' && url.pathname.startsWith('/api/admin/ai-reports/')) {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл бөлім тек әкімшіге арналған.' });
      const reportId = decodeURIComponent(url.pathname.slice('/api/admin/ai-reports/'.length));
      const report = (userDb.aiReports || []).find(item => item.id === reportId);
      if (!report) return json(res, 404, { message: 'Шағым табылмады.' });
      report.resolved = true;
      report.resolvedAt = new Date().toISOString();
      await saveUsers();
      await appendAudit(stateStore, {
        actor: { sub: admin.sub, email: admin.email }, ip: clientIp(req),
        action: 'ai-report.resolve', target: reportId
      });
      return json(res, 200, { resolved: true });
    }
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
    if (req.method === 'POST' && url.pathname === '/api/metrics') {
      // Бет ашу статистикасы. Жеке дерек сақталмайды, бірақ шексіз өсуге жол
      // бермеу үшін: IP бойынша лимит + жолдың қатаң форматы.
      const metricIp = clientIp(req);
      if (limited('metrics', metricIp, 120, 60 * 1000)) return json(res, 204);
      const body = await readBody(req).catch(() => ({}));
      const rawPath = typeof body.path === 'string' ? body.path : '';
      // Тек белгілі бет жолдары: '/xxx.html' немесе '/tulgalar/<slug>/index.html'.
      if (!/^\/[A-Za-z0-9._/-]{1,80}$/.test(rawPath) || rawPath.includes('..')) {
        return fail(res, 400, 'Жол жарамсыз.', { code: 'path' });
      }
      trackPageView(rawPath);
      return json(res, 204);
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/metrics') {
      const user = getSession(req);
      if (!isAdmin(user)) return json(res, 403, { message: 'Әкімші рұқсаты қажет.' });
      const days = Object.keys(userDb.metrics || {}).sort().slice(-7);
      const today = todayInKazakhstan();
      const todayRows = Object.entries((userDb.metrics || {})[today] || {})
        .map(([page, count]) => ({ page, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);
      const weekTotal = days.reduce((sum, day) => sum + Object.values(userDb.metrics[day] || {}).reduce((inner, value) => inner + (Number(value) || 0), 0), 0);
      return json(res, 200, { today: todayRows, weekTotal, days });
    }
    // ── Әкімші мұғалім рөлін береді/қайтарады ───────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/admin/role') {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл әрекет тек әкімшіге арналған.' });
      const body = await readBody(req);
      const targetSub = validateId(body.sub, { field: 'sub', max: 120 });
      const role = oneOf(body.role, CLASS_ROLES, { field: 'role', required: true });
      const target = userDb.users[targetSub];
      if (!target) return json(res, 404, { message: 'Қолданушы табылмады.' });
      // Әкімші email тізіміндегі адамның рөлін төмендетуге болмайды.
      if (ADMIN_EMAILS.has(String(target.email).toLowerCase()) && role !== 'admin') {
        return json(res, 400, { message: 'ADMIN_EMAILS тізіміндегі аккаунттың рөлін өзгерту мүмкін емес.' });
      }
      const previousRole = target.role || 'student';
      target.role = role;
      await saveUsers();
      await appendAudit(stateStore, {
        actor: { sub: admin.sub, email: admin.email }, ip: clientIp(req),
        action: 'user.role', target: targetSub, details: { from: previousRole, to: role }
      });
      return json(res, 200, { saved: true, role });
    }

    if (url.pathname.startsWith('/api/admin/') && url.pathname !== '/api/admin/overview') {
      const admin = getSession(req);
      if (!admin) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      if (!isAdmin(admin)) return json(res, 403, { message: 'Бұл әрекет тек әкімшіге арналған.' });

      if (req.method === 'GET' && url.pathname === '/api/admin/content') {
        return json(res, 200, { gameQuestions, gameAnswers, wordGames });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit') {
        const limit = integer(url.searchParams.get('limit'), { field: 'limit', min: 1, max: 500, fallback: 50 });
        const entries = await readAudit(stateStore, limit);
        return json(res, 200, { entries, total: entries.length });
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
        await appendAudit(stateStore, {
          actor: { sub: admin.sub, email: admin.email },
          ip: clientIp(req),
          action: 'content.update',
          target: Object.keys(next).join(','),
          details: Object.fromEntries(Object.entries(next).map(([key, value]) => [key, Array.isArray(value) ? value.length : 1]))
        });
        return json(res, 200, { saved: true, message: 'Контент Neon базасына сақталды.' });
      }
      const userMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (userMatch && req.method === 'PATCH') {
        const id = decodeURIComponent(userMatch[1]);
        const target = userDb.users[id];
        if (!target) return json(res, 404, { message: 'Қолданушы табылмады.' });
        const body = await readBody(req);
        const changes = {};
        target.profile ||= { name: 'Қолданушы', gender: 'unspecified', birthDate: '2000-01-01' };
        if (body.name !== undefined) {
          const name = text(body.name, { field: 'Аты', min: 2, max: 80, collapse: true, required: true });
          target.profile.name = name;
          changes.name = name;
        }
        target.progress ||= blankProgress();
        for (const field of ['xp', 'runs', 'best', 'streak']) {
          if (body[field] !== undefined) {
            const value = integer(body[field], { field, min: 0, max: 100000000, required: true });
            target.progress[field] = value;
            changes[field] = value;
          }
        }
        if (!Object.keys(changes).length) return fail(res, 400, 'Өзгертетін өріс берілмеді.', { code: 'empty' });
        await saveUsers();
        await appendAudit(stateStore, {
          actor: { sub: admin.sub, email: admin.email },
          ip: clientIp(req),
          action: 'user.patch',
          target: id,
          details: changes
        });
        return json(res, 200, { saved: true });
      }
      if (userMatch && req.method === 'DELETE') {
        const id = decodeURIComponent(userMatch[1]);
        const target = userDb.users[id];
        if (!target) return json(res, 404, { message: 'Қолданушы табылмады.' });
        if (target.email?.toLowerCase() === admin.email?.toLowerCase()) return json(res, 400, { message: 'Өз әкімші аккаунтыңызды бұл жерден өшіре алмайсыз.' });
        deleteAccountData(id);
        await saveUsers();
        await appendAudit(stateStore, {
          actor: { sub: admin.sub, email: admin.email },
          ip: clientIp(req),
          action: 'user.delete',
          target: id,
          details: { email: target.email }
        });
        return json(res, 200, { deleted: true });
      }
      return json(res, 404, { message: 'Әкімші API жолы табылмады.' });
    }
    if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Лидербордты көру үшін жүйеге кіріңіз.' });
      const today = todayInKazakhstan();
      const week = weekStartInKazakhstan(today);
      const users = Object.values(userDb.users).map(account => {
        const progress = account.progress || {};
        const weeklyXp = (progress.completed || [])
          .filter(item => typeof item.date === 'string' && item.date >= week)
          .reduce((sum, item) => sum + (Number(item.xp) || 0), 0);
        return {
          name: (account.profile && account.profile.name) || 'Оқушы',
          xp: Number(progress.xp) || 0,
          weeklyXp,
          streak: Number(progress.streak) || 0,
          me: account.sub === user.sub
        };
      }).sort((a, b) => b.weeklyXp - a.weeklyXp || b.xp - a.xp).slice(0, 10);
      return json(res, 200, { week, users, me: users.findIndex(item => item.me) });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/export.csv') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүктеу үшін жүйеге кіріңіз.' });
      const rows = [['Күні', 'Түрі', 'Тапсырма', 'Ұпай', 'XP']];
      for (const item of (user.progress?.completed || []).slice().reverse()) {
        rows.push([
          String(item.date || ''),
          String(item.kind || ''),
          String(item.title || ''),
          String(item.score ?? ''),
          String(item.xp ?? '')
        ]);
      }
      const csv = '\uFEFF' + rows.map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="sheshen-natizheler.csv"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...SECURITY_HEADERS
      });
      return res.end(csv);
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/state') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Деректерді алу үшін жүйеге кіріңіз.' });
      return json(res, 200, { prefs: user.prefs || {}, chats: user.chats || [] });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/state') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Деректерді сақтау үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      if (body.prefs && typeof body.prefs === 'object') {
        const source = body.prefs;
        const prefs = {};
        if (['light', 'dark'].includes(source.theme)) prefs.theme = source.theme;
        if (['kk', 'ru', 'en'].includes(source.lang)) prefs.lang = source.lang;
        if (['on', 'off'].includes(source.sound)) prefs.sound = source.sound;
        if (['low', 'medium', 'high'].includes(source.aiEffort)) prefs.aiEffort = source.aiEffort;
        if (Array.isArray(source.savedWords)) {
          prefs.savedWords = source.savedWords
            .filter(word => typeof word === 'string')
            .slice(0, 200)
            .map(word => word.slice(0, 200));
        }
        user.prefs = Object.assign(user.prefs || {}, prefs);
      }
      if (Array.isArray(body.chats)) {
        user.chats = body.chats.slice(0, 30).map(chat => ({
          id: String(chat.id || '').slice(0, 40),
          title: String(chat.title || '').slice(0, 80),
          updatedAt: Number(chat.updatedAt) || Date.now(),
          messages: (Array.isArray(chat.messages) ? chat.messages : []).slice(-100).map(message => ({
            role: message && message.role === 'user' ? 'user' : 'bot',
            text: String((message && message.text) || '').slice(0, 5000)
          }))
        })).filter(chat => chat.id);
      }
      await saveUsers();
      return json(res, 200, { saved: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/profile') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Профильді көру үшін жүйеге кіріңіз.' });
      const hadCode = Boolean(user.refCode);
      const refCode = refCodeFor(user);
      if (!hadCode) await saveUsers();
      const referrals = Object.values(userDb.users).filter(account => account.referredBy === user.sub).length;
      return json(res, 200, { email: user.email, profile: user.profile || null, refCode, referrals, hasPassword: Boolean(user.passwordHash) });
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
    if (req.method === 'GET' && url.pathname === '/api/auth/cases') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Дау ойыны үшін жүйеге кіріңіз.' });
      const today = todayInKazakhstan();
      const done = (user.progress?.completed || []).some(item => item.id === `case:${today}`);
      // Екі режим бар:
      //   ?mode=branch — тармақталған оқу режимі: әр нұсқаның салдары керек,
      //                  сол үшін answer/explanation/branches БЕРІЛЕДІ (балл жоқ).
      //   әдепкі — квиз режимі: дұрыс жауап жасырылады.
      const mode = url.searchParams.get('mode');
      if (mode === 'branch') {
        return json(res, 200, { done, mode: 'branch', cases: debateCases });
      }
      return json(res, 200, {
        done,
        cases: debateCases.map(({ answer, explanation, ...rest }) => rest)
      });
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
      if (!['daily', 'quiz', 'case'].includes(kind) || !/^[\w:-]{1,100}$/.test(eventId) || !title) {
        return json(res, 400, { message: 'Үлгерім деректері дұрыс емес.' });
      }
      let score = 1;
      let caseResults = null;
      // Қате жауаптарды кейін қайталауға қосу үшін сыртқа шығарамыз.
      let quizAnswerMap = null;
      let quizQuestionIds = [];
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
        quizAnswerMap = answerMap;
        quizQuestionIds = [...challenge.questionIds];
      }
      if (kind === 'case') {
        const answers = body.answers;
        if (!Array.isArray(answers) || answers.length !== debateCases.length) return json(res, 400, { message: 'Барлық кейске жауап беріңіз.' });
        const caseAnswers = new Map();
        for (const answer of answers) {
          if (!answer || typeof answer.caseId !== 'string' || typeof answer.optionId !== 'string' || caseAnswers.has(answer.caseId)) return json(res, 400, { message: 'Жауаптардың пішімі қате.' });
          caseAnswers.set(answer.caseId, answer.optionId);
        }
        if (caseAnswers.size !== debateCases.length || debateCases.some(item => !caseAnswers.has(item.id))) return json(res, 400, { message: 'Кейстер сәйкес емес.' });
        score = debateCases.reduce((total, item) => total + Number(caseAnswers.get(item.id) === item.answer), 0);
        caseResults = debateCases.map(item => ({
          id: item.id,
          correct: caseAnswers.get(item.id) === item.answer,
          answer: item.answer,
          explanation: item.explanation
        }));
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
        : kind === 'case' ? eventId === `case:${today}`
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
      // Фаза 3: қате жауаптарды қайталау қатарына қосамыз (1, 3, 7, 14 күн).
      if (kind === 'quiz' && quizAnswerMap) {
        for (const questionId of quizQuestionIds) {
          if (quizAnswerMap.get(questionId) !== gameAnswers[questionId]) addToReview(user, questionId, 'quiz');
        }
      }
      if (kind === 'quiz') delete user.activeQuiz;
      progress.done[eventId] = today;
      progress.completed.unshift(...completed);
      progress.completed = progress.completed.slice(0, 200);
      applyWeeklyChallenge(progress, today);
      await saveUsers();
      return json(res, 201, { saved: true, progress, ...(caseResults ? { caseResults } : {}) });
    }
    // ══ ФАЗА 5: Мұғалім кабинеті ══════════════════════════════════════════

    // Рөлді анықтау көмекшісі (әкімші email тізімі басым).
    const userRole = account => roleOf(account, ADMIN_EMAILS);
    const requireTeacher = account => ['teacher', 'admin'].includes(userRole(account));

    // ── Менің рөлім және қолжетімді мүмкіндіктер ─────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/role') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Рөлді білу үшін жүйеге кіріңіз.' });
      const role = userRole(user);
      return json(res, 200, {
        role,
        canTeach: ['teacher', 'admin'].includes(role),
        canAdmin: role === 'admin'
      });
    }


    // ── Сыныптар (мұғалім) ──────────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/classes') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Сыныптарды көру үшін жүйеге кіріңіз.' });
      const role = userRole(user);
      if (['teacher', 'admin'].includes(role)) {
        return json(res, 200, { role, classes: teacherClasses(userDb, user.sub) });
      }
      // Оқушы өз мүшеліктерін көреді.
      const joined = Object.entries(userDb.classMembers || {})
        .filter(([, members]) => members.includes(user.sub))
        .map(([classId]) => userDb.classes?.[classId])
        .filter(Boolean)
        .map(item => ({ id: item.id, name: item.name, school: item.school || '', teacherName: userDb.users[item.teacherId]?.profile?.name || 'Мұғалім' }));
      return json(res, 200, { role, classes: joined });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/classes') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Сынып құру үшін жүйеге кіріңіз.' });
      if (!requireTeacher(user)) return json(res, 403, { message: 'Сынып құру үшін мұғалім рөлі қажет. Әкімшіге хабарласыңыз.' });
      if (limited('class-create', user.sub, 10, 60 * 60 * 1000)) return json(res, 429, { message: 'Тым көп сынып құрдыңыз.' });
      const body = await readBody(req);
      const name = text(body.name, { field: 'Сынып атауы', min: 2, max: 80, required: true });
      const school = text(body.school || '', { field: 'Мектеп', max: 120 });
      const classroom = createClass(userDb, { teacherId: user.sub, name, school });
      await saveUsers();
      await appendAudit(stateStore, {
        actor: { sub: user.sub, email: user.email }, ip: clientIp(req),
        action: 'class.create', target: classroom.id, details: { name: classroom.name }
      });
      return json(res, 201, { class: classroom });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/classes/join') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Сыныпқа қосылу үшін жүйеге кіріңіз.' });
      if (limited('class-join', user.sub, 20, 60 * 60 * 1000)) return json(res, 429, { message: 'Тым көп әрекет. Сәл күтіңіз.' });
      const body = await readBody(req);
      const code = text(body.code, { field: 'Код', min: 4, max: 12, required: true }).toUpperCase();
      const classroom = classByCode(userDb, code);
      if (!classroom) return json(res, 404, { message: 'Бұл код бойынша сынып табылмады.' });
      if (classroom.archived) return json(res, 409, { message: 'Бұл сынып мұрағатталған.' });
      const result = addMember(userDb, classroom.id, user.sub);
      if (result.added) await saveUsers();
      return json(res, 200, {
        joined: true,
        alreadyMember: Boolean(result.alreadyMember),
        class: { id: classroom.id, name: classroom.name, school: classroom.school || '' },
        teacher: userDb.users[classroom.teacherId]?.profile?.name || 'Мұғалім',
        // Оқушы қандай деректерін мұғалім көретінін БІЛУІ керек.
        privacy: {
          teacherSees: ['Аты-жөні', 'XP', 'Квиз саны', 'Үздік ұпай', 'Streak', 'Соңғы белсенділік күні', 'Әлсіз тақырыптар'],
          teacherDoesNotSee: ['Gmail мекенжайы', 'Туған күні', 'Пароль', 'Жеке чат тарихы', 'Сақталған сөздер']
        }
      });
    }
    if (url.pathname.startsWith('/api/auth/classes/')) {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүйеге кіріңіз.' });
      const rest = url.pathname.slice('/api/auth/classes/'.length);
      const [rawId, action] = rest.split('/');
      const classId = decodeURIComponent(rawId || '');
      const classroom = userDb.classes?.[classId];
      if (!classroom) return json(res, 404, { message: 'Сынып табылмады.' });
      const isOwner = classroom.teacherId === user.sub || isAdmin(user);
      const isMember = (userDb.classMembers?.[classId] || []).includes(user.sub);
      if (!isOwner && !isMember) return json(res, 403, { message: 'Бұл сыныпқа рұқсатыңыз жоқ.' });

      if (req.method === 'GET' && !action) {
        const today = todayInKazakhstan();
        const week = weekStartInKazakhstan(today);
        const rows = classRoster(userDb, classId, { weekStart: week, today });
        return json(res, 200, {
          class: { id: classroom.id, name: classroom.name, school: classroom.school || '', joinCode: isOwner ? classroom.joinCode : null },
          rows,
          weakTopics: classWeakTopics(rows),
          stats: {
            members: rows.length,
            activeToday: rows.filter(row => row.activeToday).length,
            averageXp: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.xp, 0) / rows.length) : 0
          }
        });
      }
      if (req.method === 'GET' && action === 'export.csv') {
        if (!isOwner) return json(res, 403, { message: 'Экспорт тек мұғалімге рұқсат.' });
        const today = todayInKazakhstan();
        const rows = classRoster(userDb, classId, { weekStart: weekStartInKazakhstan(today), today });
        const csv = rosterCsv(rows);
        // HTTP тақырыптары тек ASCII болуы керек: кириллицаны filename-ке қосуға
        // болмайды (ERR_INVALID_CHAR). Сондықтан латын атау + RFC 5987 filename*.
        const safeId = classId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'class';
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="sheshen-class-${safeId}.csv"; filename*=UTF-8''${encodeURIComponent(`sheshen-synyp-${safeId}.csv`)}`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          ...SECURITY_HEADERS
        });
        return res.end(csv);
      }
      if (req.method === 'POST' && action === 'assignments') {
        if (!isOwner) return json(res, 403, { message: 'Тапсырманы тек мұғалім береді.' });
        const body = await readBody(req);
        const kind = oneOf(body.kind, ASSIGNMENT_KINDS, { field: 'kind', required: true });
        const title = text(body.title, { field: 'Тапсырма атауы', min: 2, max: 120, required: true });
        const instructions = text(body.instructions || '', { field: 'Нұсқаулық', max: 1000 });
        const targetRef = body.targetRef ? text(body.targetRef, { field: 'Нысан', max: 80 }) : null;
        let dueAt = null;
        if (body.dueAt) {
          const raw = text(body.dueAt, { field: 'Мерзімі', min: 10, max: 30 });
          const parsed = new Date(raw);
          if (Number.isNaN(parsed.valueOf())) return fail(res, 400, 'Мерзімі жарамсыз.', { code: 'date', field: 'dueAt' });
          dueAt = parsed.toISOString();
        }
        const assignment = createAssignment(userDb, { classId, teacherId: user.sub, kind, title, instructions, dueAt, targetRef });
        // Барлық оқушыға 'pending' күйін қоямыз.
        for (const sub of userDb.classMembers[classId] || []) {
          setAssignmentStatus(userDb, assignment.id, sub, 'pending');
        }
        await saveUsers();
        await appendAudit(stateStore, {
          actor: { sub: user.sub, email: user.email }, ip: clientIp(req),
          action: 'assignment.create', target: assignment.id, details: { classId, kind }
        });
        return json(res, 201, { assignment });
      }
      if (req.method === 'DELETE' && action) {
        if (!isOwner) return json(res, 403, { message: 'Өшіруге рұқсат жоқ.' });
        const assignmentId = decodeURIComponent(action);
        if (userDb.assignments?.[assignmentId]) {
          delete userDb.assignments[assignmentId];
          delete userDb.assignmentStatus?.[assignmentId];
          await saveUsers();
          await appendAudit(stateStore, {
            actor: { sub: user.sub, email: user.email }, ip: clientIp(req),
            action: 'assignment.delete', target: assignmentId, details: { classId }
          });
          return json(res, 200, { deleted: true });
        }
        const memberSub = assignmentId;
        if (removeMember(userDb, classId, memberSub)) {
          await saveUsers();
          await appendAudit(stateStore, {
            actor: { sub: user.sub, email: user.email }, ip: clientIp(req),
            action: 'class.removeMember', target: memberSub, details: { classId }
          });
          return json(res, 200, { removed: true });
        }
        return json(res, 404, { message: 'Жазба табылмады.' });
      }
      return json(res, 404, { message: 'Сынып API жолы табылмады.' });
    }

    // ── Менің тапсырмаларым (оқушы) және сынып тапсырмалары (мұғалім) ────
    if (req.method === 'GET' && url.pathname === '/api/auth/assignments') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Тапсырмаларды көру үшін жүйеге кіріңіз.' });
      // Мұғалім ?class=<id> арқылы өз сыныбының тапсырмаларын алады.
      const requestedClass = url.searchParams.get('class');
      if (requestedClass) {
        const classroom = userDb.classes?.[requestedClass];
        if (!classroom) return json(res, 404, { message: 'Сынып табылмады.' });
        if (classroom.teacherId !== user.sub && !isAdmin(user)) {
          return json(res, 403, { message: 'Бұл сыныптың тапсырмаларын көруге рұқсатыңыз жоқ.' });
        }
        const items = Object.values(userDb.assignments || {})
          .filter(assignment => assignment.classId === requestedClass)
          .map(assignment => {
            const statuses = userDb.assignmentStatus?.[assignment.id] || {};
            const members = userDb.classMembers?.[requestedClass] || [];
            return {
              ...assignment,
              className: classroom.name,
              doneCount: members.filter(sub => statuses[sub]?.status === 'done').length,
              memberCount: members.length,
              overdue: assignment.dueAt ? new Date(assignment.dueAt) < new Date() : false
            };
          })
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return json(res, 200, { assignments: items, role: 'teacher' });
      }
      const classIds = Object.entries(userDb.classMembers || {})
        .filter(([, members]) => members.includes(user.sub))
        .map(([classId]) => classId);
      const items = Object.values(userDb.assignments || {})
        .filter(assignment => classIds.includes(assignment.classId))
        .map(assignment => {
          const state = userDb.assignmentStatus?.[assignment.id]?.[user.sub] || {};
          const classroom = userDb.classes?.[assignment.classId];
          return {
            ...assignment,
            className: classroom?.name || '',
            teacherName: userDb.users[assignment.teacherId]?.profile?.name || 'Мұғалім',
            status: state.status || 'pending',
            score: state.score ?? null,
            completedAt: state.completedAt || null,
            overdue: assignment.dueAt ? new Date(assignment.dueAt) < new Date() && state.status !== 'done' : false
          };
        })
        .sort((a, b) => String(a.dueAt || '9999').localeCompare(String(b.dueAt || '9999')));
      return json(res, 200, { assignments: items, role: 'student' });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/assignments') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Тапсырманы белгілеу үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      const assignmentId = validateId(body.assignmentId, { field: 'assignmentId', max: 80 });
      const assignment = userDb.assignments?.[assignmentId];
      if (!assignment) return json(res, 404, { message: 'Тапсырма табылмады.' });
      if (!(userDb.classMembers?.[assignment.classId] || []).includes(user.sub)) {
        return json(res, 403, { message: 'Бұл тапсырма сіздің сыныбыңыздікі емес.' });
      }
      const status = oneOf(body.status, ['in_progress', 'done'], { field: 'status', required: true });
      const score = body.score === undefined ? null : integer(body.score, { field: 'score', min: 0, max: 100 });
      setAssignmentStatus(userDb, assignmentId, user.sub, status, { score });
      await saveUsers();
      return json(res, 200, { saved: true });
    }

    // ── Тапсырма есебі (мұғалім) ─────────────────────────────────────────
    if (req.method === 'GET' && url.pathname.startsWith('/api/auth/assignments/')) {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жүйеге кіріңіз.' });
      const assignmentId = decodeURIComponent(url.pathname.slice('/api/auth/assignments/'.length));
      const report = assignmentReport(userDb, assignmentId);
      if (!report) return json(res, 404, { message: 'Тапсырма табылмады.' });
      const classroom = userDb.classes?.[report.assignment.classId];
      if (!classroom) return json(res, 404, { message: 'Сынып табылмады.' });
      if (classroom.teacherId !== user.sub && !isAdmin(user)) {
        return json(res, 403, { message: 'Бұл тапсырманың есебін тек мұғалім көреді.' });
      }
      return json(res, 200, report);
    }

    // ══ ФАЗА 4: Ойын және мотивация ═══════════════════════════════════════

    // ── Жетістік белгілері ───────────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/badges') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жетістіктерді көру үшін жүйеге кіріңіз.' });
      // Жаңа белгілерді есептеп береміз (оқу кезінде де берілуі мүмкін).
      const awarded = awardBadges(user, badgesCatalog);
      if (awarded.length) await saveUsers();
      return json(res, 200, { badges: badgeStatus(user, badgesCatalog), newlyAwarded: awarded });
    }

    // ── Сынып/мектеп лигасы ──────────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/league') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Лиганы көру үшін жүйеге кіріңіз.' });
      const today = todayInKazakhstan();
      const week = weekStartInKazakhstan(today);
      // Сынып коды берілсе — сол сынып мүшелері, әйтпесе барлық оқушылар.
      const classId = String(url.searchParams.get('class') || '').slice(0, 40);
      let members;
      if (classId) {
        const classroom = userDb.classes?.[classId];
        if (!classroom) return json(res, 404, { message: 'Сынып табылмады.' });
        if (classroom.teacherId !== user.sub && !isAdmin(user)) {
          // Оқушы тек өз сыныбын көреді.
          const isMember = (userDb.classMembers?.[classId] || []).includes(user.sub);
          if (!isMember) return json(res, 403, { message: 'Бұл сыныпқа рұқсатыңыз жоқ.' });
        }
        members = (userDb.classMembers?.[classId] || []).map(sub => userDb.users[sub]).filter(Boolean);
      } else {
        members = Object.values(userDb.users);
      }
      const ranked = members.map(account => {
        const progress = account.progress || {};
        const weeklyXp = (progress.completed || [])
          .filter(item => typeof item.date === 'string' && item.date >= week)
          .reduce((sum, item) => sum + (Number(item.xp) || 0), 0);
        return {
          sub: account.sub,
          name: (account.profile && account.profile.name) || 'Оқушы',
          weeklyXp,
          xp: Number(progress.xp) || 0,
          streak: Number(progress.streak) || 0,
          me: account.sub === user.sub
        };
      }).sort((a, b) => b.weeklyXp - a.weeklyXp || b.xp - a.xp).slice(0, 20);
      return json(res, 200, { week, members: ranked, me: ranked.findIndex(item => item.me), classId: classId || null });
    }

    // ── Дуэль режимі (SSE) ───────────────────────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/duel') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Дуэль үшін жүйеге кіріңіз.' });
      if (limited('duel-create', user.sub, 10, 10 * 60 * 1000)) return json(res, 429, { message: 'Тым көп бөлме құрдыңыз. Сәл күтіңіз.' });
      // Кездейсоқ 10 сұрақ.
      const pool = [...gameQuestions];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const room = createRoom(user.sub, user.profile?.name || 'Оқушы', pool.map(question => question.id));
      return json(res, 201, { roomCode: room.code, expiresAt: room.expiresAt, total: room.questionIds.length });
    }
    if (url.pathname.startsWith('/api/duel/')) {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Дуэль үшін жүйеге кіріңіз.' });
      const rest = url.pathname.slice('/api/duel/'.length);
      const [rawCode, action] = rest.split('/');
      const code = String(rawCode || '').toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(code)) return fail(res, 400, 'Бөлме коды жарамсыз.', { code: 'room' });

      if (req.method === 'POST' && action === 'join') {
        const result = joinRoom(code, user.sub, user.profile?.name || 'Оқушы');
        if (result.error) return json(res, result.status, { message: result.error });
        return json(res, 200, roomState(result.room));
      }
      if (req.method === 'POST' && action === 'start') {
        const result = startRoom(code, user.sub);
        if (result.error) return json(res, result.status, { message: result.error });
        return json(res, 200, roomState(result.room));
      }
      if (req.method === 'GET' && action === 'state') {
        const room = getRoom(code);
        if (!room) return json(res, 404, { message: 'Бөлме табылмады.' });
        return json(res, 200, roomState(room));
      }
      if (req.method === 'GET' && action === 'events') {
        const room = getRoom(code);
        if (!room) return json(res, 404, { message: 'Бөлме табылмады.' });
        if (room.host.sub !== user.sub && room.guest?.sub !== user.sub) {
          return json(res, 403, { message: 'Сіз бұл бөлмеге қатысушы емессіз.' });
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          ...SECURITY_HEADERS
        });
        const detach = subscribe(room, res);
        req.on('close', detach);
        return;
      }
      if (req.method === 'GET' && action === 'questions') {
        const room = getRoom(code);
        if (!room) return json(res, 404, { message: 'Бөлме табылмады.' });
        if (room.host.sub !== user.sub && room.guest?.sub !== user.sub) {
          return json(res, 403, { message: 'Сіз бұл бөлмеге қатысушы емессіз.' });
        }
        // Дұрыс жауаптар жасырылады.
        const byId = new Map(gameQuestions.map(question => [question.id, question]));
        return json(res, 200, {
          questions: room.questionIds.map(id => {
            const question = byId.get(id);
            return question ? { id: question.id, prompt: question.prompt, context: question.context || '', options: question.options } : null;
          }).filter(Boolean)
        });
      }
      if (req.method === 'POST' && action === 'answer') {
        const body = await readBody(req);
        const questionIndex = integer(body.questionIndex, { field: 'questionIndex', min: 0, max: 20, required: true });
        const answerId = validateId(body.answerId, { field: 'answerId', max: 40 });
        const result = submitAnswer(code, user.sub, { questionIndex, answerId }, id => gameAnswers[id]);
        if (result.error) return json(res, result.status, { message: result.error });
        return json(res, 200, { state: roomState(result.room), correct: result.correct, side: result.side });
      }
      return json(res, 404, { message: 'Дуэль API жолы табылмады.' });
    }

    // ── Шешендік жарыс (AI бағалайды) ────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/contest') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жарыс үшін жүйеге кіріңіз.' });
      const week = isoWeek();
      const contests = Array.isArray(userDb.speechContests) ? userDb.speechContests : [];
      const weekly = contests.filter(item => item.week === week).sort((a, b) => (b.score || 0) - (a.score || 0));
      const mine = weekly.find(item => item.userId === user.sub) || null;
      const top = weekly.slice(0, 10).map(item => ({
        name: userDb.users[item.userId]?.profile?.name || 'Оқушы',
        score: item.score || 0,
        createdAt: item.createdAt,
        me: item.userId === user.sub
      }));
      return json(res, 200, { week, topics: CONTEST_TOPICS, mine, top, canSubmit: !mine });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/contest') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Жарыс үшін жүйеге кіріңіз.' });
      if (limited('contest', user.sub, 3, 60 * 60 * 1000)) return json(res, 429, { message: 'Сағатына 3 әрекет. Сәл күтіңіз.' });
      const body = await readBody(req);
      const speechText = text(body.text, { field: 'Мәтін', min: 120, max: 3000, required: true });
      const topic = text(body.topic || '', { field: 'Тақырып', max: 80 });
      const week = isoWeek();
      userDb.speechContests ||= [];
      // Аптасына бір жіберу.
      if (userDb.speechContests.some(item => item.userId === user.sub && item.week === week)) {
        return json(res, 409, { message: 'Бұл аптада мәтін жібердіңіз. Келесі аптада қайталап көріңіз.' });
      }
      // AI бағалау (провайдер болмаса — қарапайым эвристика).
      let score = null;
      let feedback = null;
      try {
        const result = await generateAI(
          `Мына 1 минуттық шешендік сөз мәтінін бағала. Тақырып: ${topic || 'еркін'}.

Мәтін:
${speechText}

Нәтижені тек JSON түрінде қайтар: {"score": 0-100, "structure": "...", "evidence": "...", "language": "...", "advice": "..."}`,
          'coach', [], 'low'
        );
        const match = String(result.answer || '').match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          score = Math.max(0, Math.min(100, Number(parsed.score) || 0));
          feedback = {
            structure: String(parsed.structure || '').slice(0, 400),
            evidence: String(parsed.evidence || '').slice(0, 400),
            language: String(parsed.language || '').slice(0, 400),
            advice: String(parsed.advice || '').slice(0, 600)
          };
        }
      } catch (error) {
        log.warn('contest.ai', { error: errorInfo(error) });
      }
      if (score === null) {
        // AI қолжетімсіз: қарапайым эвристика (ұзындық, құрылым, сөз байлығы).
        const words = speechText.split(/\s+/).filter(Boolean);
        const unique = new Set(words.map(word => word.toLowerCase())).size;
        const hasIntro = /кіріспе|бірінші|алдымен|бүгін/i.test(speechText);
        const hasConclusion = /қорытынды|соңында|осылайша|демек/i.test(speechText);
        score = Math.min(100, Math.round(
          Math.min(40, words.length / 3) +
          Math.min(25, unique / 2) +
          (hasIntro ? 15 : 0) + (hasConclusion ? 20 : 0)
        ));
        feedback = {
          structure: hasIntro && hasConclusion ? 'Кіріспе мен қорытынды бар — жақсы.' : 'Кіріспе немесе қорытынды жетіспейді.',
          evidence: 'Дәлел ретінде нақты мысал, тарихи дерек қосыңыз.',
          language: `Сөз саны: ${words.length}, қайталанбайтын сөз: ${unique}.`,
          advice: 'AI бағасы қолжетімсіз болды, бұл баға шамамен есептелген.'
        };
      }
      const contest = {
        id: randomToken(8).toString('hex'),
        userId: user.sub,
        text: speechText.slice(0, 3000),
        topic,
        score,
        feedback,
        week,
        createdAt: new Date().toISOString()
      };
      userDb.speechContests.unshift(contest);
      userDb.speechContests = userDb.speechContests.slice(0, 500);
      user.contestCount = (Number(user.contestCount) || 0) + 1;
      const awarded = awardBadges(user, badgesCatalog);
      await saveUsers();
      return json(res, 201, { contest: { id: contest.id, score, feedback, week }, newlyAwarded: awarded });
    }

    // ── Сертификатты тексеру (QR) ────────────────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/auth/certificate') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Сертификат үшін жүйеге кіріңіз.' });
      if (limited('cert', user.sub, 10, 60 * 60 * 1000)) return json(res, 429, { message: 'Тым көп әрекет.' });
      const body = await readBody(req);
      const rank = text(body.rank || '', { field: 'Дәреже', max: 60 });
      const kind = oneOf(body.kind, ['quiz-perfect', 'contest', 'streak'], { field: 'kind', fallback: 'quiz-perfect' });
      userDb.certificates ||= [];
      // Қайталанып кетпес үшін бар сертификатты қайтарамыз.
      const existing = userDb.certificates.find(item => item.userId === user.sub && item.kind === kind && item.rank === rank);
      if (existing) return json(res, 200, { id: existing.id, verifyUrl: `${env.PUBLIC_ORIGIN || ''}/verify/${existing.id}`, existing: true });
      const certificate = {
        id: randomToken(9).toString('hex').toUpperCase(),
        userId: user.sub,
        holderName: user.profile?.name || 'Оқушы',
        rank,
        kind,
        issuedAt: new Date().toISOString()
      };
      userDb.certificates.push(certificate);
      userDb.certificates = userDb.certificates.slice(-2000);
      await saveUsers();
      return json(res, 201, { id: certificate.id, verifyUrl: `${env.PUBLIC_ORIGIN || ''}/verify/${certificate.id}`, certificate });
    }

    // ── Сертификатты тексеру беті және API ──────────────────────────────
    // /verify/<ID> — адамға арналған бет (кірусіз), /api/verify/<ID> — JSON.
    if (req.method === 'GET' && url.pathname.startsWith('/api/verify/')) {
      const verifyId = decodeURIComponent(url.pathname.slice('/api/verify/'.length)).toUpperCase();
      if (!/^[A-F0-9]{8,32}$/.test(verifyId)) return fail(res, 400, 'Сертификат коды жарамсыз.', { code: 'code' });
      const certificate = (userDb.certificates || []).find(item => item.id === verifyId);
      if (!certificate) return json(res, 404, { valid: false, message: 'Мұндай сертификат табылмады.' });
      return json(res, 200, {
        valid: true,
        id: certificate.id,
        holderName: certificate.holderName,
        rank: certificate.rank,
        kind: certificate.kind,
        issuedAt: certificate.issuedAt,
        // Жеке дерек (email, sub) жарияланбайды.
      });
    }
    if (req.method === 'GET' && /^\/verify\/[A-Za-z0-9]{4,32}\/?$/.test(url.pathname)) {
      const verifyId = url.pathname.replace(/^\/verify\//, '').replace(/\/$/, '').toUpperCase();
      const certificate = (userDb.certificates || []).find(item => item.id === verifyId);
      const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
      const body = certificate
        ? `<main class="verify-card is-valid">
             <span class="verify-badge" aria-hidden="true">✓</span>
             <h1>Сертификат расталды</h1>
             <dl>
               <div><dt>Иесі</dt><dd>${escape(certificate.holderName)}</dd></div>
               <div><dt>Дәрежесі</dt><dd>${escape(certificate.rank || '—')}</dd></div>
               <div><dt>Код</dt><dd><code>${escape(certificate.id)}</code></dd></div>
               <div><dt>Берілген күні</dt><dd>${escape(new Intl.DateTimeFormat('kk-KZ', { dateStyle: 'long' }).format(new Date(certificate.issuedAt)))}</dd></div>
             </dl>
             <p class="verify-note">Бұл сертификат «Шешен сөз» платформасында берілген.</p>
           </main>`
        : `<main class="verify-card is-invalid">
             <span class="verify-badge" aria-hidden="true">✕</span>
             <h1>Сертификат табылмады</h1>
             <p>«${escape(verifyId)}» коды бойынша жазба жоқ. Кодты дұрыс енгізгеніңізді тексеріңіз.</p>
           </main>`;
      res.writeHead(certificate ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...SECURITY_HEADERS });
      res.end(`<!doctype html><html lang="kk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Сертификатты тексеру — Шешен сөз</title><link rel="stylesheet" href="/styles/styles.css"><link rel="stylesheet" href="/styles/verify.css"></head><body class="verify-page">${body}<footer><a href="/index.html">← Басты бетке</a></footer></body></html>`);
      return;
    }

    // ══ ФАЗА 3: Оқу функциялары ═══════════════════════════════════════════

    // ── Байланыс графы, уақыт сызығы, карта (кірусіз де қолжетімді) ─────
    if (req.method === 'GET' && url.pathname === '/api/people') {
      return json(res, 200, { people: peopleCatalog });
    }
    if (req.method === 'GET' && url.pathname === '/api/people/graph') {
      return json(res, 200, buildGraph(relationsData, peopleCatalog));
    }
    if (req.method === 'GET' && url.pathname === '/api/people/timeline') {
      return json(res, 200, { groups: buildTimeline(peopleCatalog) });
    }
    if (req.method === 'GET' && url.pathname === '/api/people/regions') {
      return json(res, 200, { regions: buildRegions(peopleCatalog) });
    }
    if (url.pathname.startsWith('/api/people/')) {
      const slug = decodeURIComponent(url.pathname.slice('/api/people/'.length)).replace(/\/+$/, '');
      if (!/^[a-z0-9-]{2,60}$/.test(slug)) return fail(res, 400, 'Тұлға идентификаторы жарамсыз.', { code: 'slug' });
      const person = peopleCatalog.find(item => item.slug === slug);
      if (!person) return json(res, 404, { message: 'Тұлға табылмады.' });
      const edges = relationsData.filter(edge => edge.from === slug || edge.to === slug).map(edge => {
        const otherSlug = edge.from === slug ? edge.to : edge.from;
        const other = peopleCatalog.find(item => item.slug === otherSlug);
        return { slug: otherSlug, name: other?.name || otherSlug, type: edge.type, note: edge.note };
      });
      return json(res, 200, { person, relations: edges });
    }

    // ── Флэшкарталар (тұлғалар мен терминдер) ────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/flashcards') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Флэшкарталар үшін жүйеге кіріңіз.' });
      const state = ensureLearning(user).flashcards;
      // Карталар: 50 тұлға + негізгі терминдер.
      const cards = [
        ...peopleCatalog.map(person => ({
          id: `person:${person.slug}`,
          kind: 'person',
          front: person.name,
          back: `${person.role}. ${person.years}. ${person.region}`,
          slug: person.slug
        })),
        ...FLASHCARD_TERMS.map((term, index) => ({
          id: `term:${index + 1}`,
          kind: 'term',
          front: term[0],
          back: term[1]
        }))
      ].map(card => ({ ...card, known: Boolean(state[card.id]?.known), seen: Boolean(state[card.id]) }));
      return json(res, 200, { cards, summary: flashcardSummary(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/flashcards') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Флэшкарталар үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      const cardId = validateId(body.cardId, { field: 'cardId', max: 80 });
      if (typeof body.known !== 'boolean') return fail(res, 400, 'known логикалық мән болуы керек.', { code: 'type', field: 'known' });
      markFlashcard(user, cardId, body.known);
      await saveUsers();
      return json(res, 200, { saved: true, summary: flashcardSummary(user) });
    }

    // ── Қайталау (spaced repetition) ─────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/review') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Қайталау үшін жүйеге кіріңіз.' });
      const due = dueReviewItems(user);
      // Әр сұрақтың мазмұнын контенттен толықтырамыз.
      const questionById = new Map(gameQuestions.map(question => [question.id, question]));
      const wordById = new Map(wordGames.map(item => [item.id, item]));
      const items = due.map(item => {
        const question = questionById.get(item.questionId);
        if (question) {
          // Дұрыс жауапты клиентке жібермейміз: тексеру серверде (`/api/auth/review` POST).
          return { ...item, kind: 'quiz', prompt: question.prompt, context: question.context || '', options: question.options };
        }
        const word = wordById.get(item.questionId);
        if (word) {
          return { ...item, kind: 'wordgame', prompt: `«${word.quote}» сөзінің авторы кім?`, options: word.optionsAuthor.map((label, index) => ({ id: String(index), label })) };
        }
        return { ...item, kind: 'other', prompt: item.questionId, options: [] };
      });
      return json(res, 200, { items, summary: reviewSummary(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/review') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Қайталау үшін жүйеге кіріңіз.' });
      if (limited('review', user.sub, 120, 60 * 1000)) return json(res, 429, { message: 'Тым көп сұрау. Сәл күтіңіз.' });
      const body = await readBody(req);
      const questionId = validateId(body.questionId, { field: 'questionId', max: 100 });
      const learning = ensureLearning(user);
      const current = learning.review[questionId];
      if (!current) return json(res, 404, { message: 'Бұл сұрақ қайталау қатарында жоқ.' });
      // Дұрыстығын СЕРВЕР анықтайды: клиент тек таңдаған нұсқаны жібереді.
      let correct;
      if (typeof body.answerId === 'string') {
        const question = gameQuestions.find(item => item.id === questionId);
        if (question) {
          correct = gameAnswers[questionId] === body.answerId;
        } else {
          const word = wordGames.find(item => item.id === questionId);
          if (word) {
            const chosen = Number(body.answerId);
            correct = word.optionsAuthor[chosen] === word.author;
          } else {
            correct = false;
          }
        }
      } else {
        // Флэшкарта сияқты өзін-өзі бағалайтын жазбалар үшін.
        correct = body.correct === true;
      }
      const result = nextReview(current.step, correct);
      recordReviewResult(user, questionId, correct, result);
      // Дұрыс жауап үшін де XP (күнделікті лимитпен).
      let earned = 0;
      if (correct) {
        const today = todayInKazakhstan();
        const granted = grantXp(user.progress ||= blankProgress(), 3, today);
        earned = granted.earned;
      }
      await saveUsers();
      return json(res, 200, { saved: true, correct, graduated: result.graduated, earned, summary: reviewSummary(user) });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/review/summary') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Қайталау үшін жүйеге кіріңіз.' });
      return json(res, 200, reviewSummary(user));
    }

    // ── Диагностикалық тест (кіру деңгейін анықтау) ─────────────────────
    if (req.method === 'GET' && url.pathname === '/api/auth/diagnostic') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Диагностика үшін жүйеге кіріңіз.' });
      const learning = ensureLearning(user);
      const previous = learning.diagnostic || null;
      // 10 сұрақ: әр тақырыптан 2-ден (билер, жыраулар, тарих, түрлері, дау).
      const questions = buildDiagnosticQuestions();
      return json(res, 200, {
        questions: questions.map(({ answer, ...rest }) => rest),
        previous: previous ? { takenAt: previous.takenAt, weakTopics: previous.weakTopics, topicScores: previous.topicScores } : null,
        recommendations: recommendations(user)
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/diagnostic') {
      const user = getSession(req);
      if (!user) return json(res, 401, { message: 'Диагностика үшін жүйеге кіріңіз.' });
      const body = await readBody(req);
      const answers = validateArray(body.answers, { field: 'answers', min: 1, max: 20, required: true });
      const questions = buildDiagnosticQuestions();
      const byId = new Map(questions.map(question => [question.id, question]));
      const graded = [];
      for (const answer of answers) {
        if (!answer || typeof answer !== 'object') continue;
        const question = byId.get(String(answer.questionId || ''));
        if (!question) continue;
        graded.push({ topic: question.topic, correct: answer.answerId === question.answer, questionId: question.id });
      }
      if (!graded.length) return fail(res, 400, 'Жарамды жауап табылмады.', { code: 'answers' });
      const result = analyzeDiagnostic(graded);
      saveDiagnostic(user, result);
      await saveUsers();
      return json(res, 200, {
        topicScores: result.topicScores,
        weakTopics: result.weakTopics,
        correct: graded.filter(item => item.correct).length,
        total: graded.length,
        recommendations: recommendations(user)
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/word-games') {      const user = getSession(req);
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
      const xp = Math.min(score * 5, Math.max(0, 150 - progress.dailyXp)); progress.xp = (Number(progress.xp) || 0) + xp; progress.dailyXp += xp; progress.done[eventId] = today; progress.completed.unshift({ id: eventId, kind: type, title: type === 'author' ? 'Сөз авторын тап' : 'Сөйлемді жалғастыр', date: today, score, xp }); progress.completed = progress.completed.slice(0, 200);
      // Фаза 3: қате жауап берілген сөз ойындарын қайталауға қосамыз.
      for (const questionId of challenge.ids) {
        const item = bank.get(questionId);
        if (item && answers.get(questionId) !== (type === 'author' ? item.author : item.end)) {
          addToReview(user, questionId, 'wordgame');
        }
      }
      delete user.activeWordGames[type]; applyWeeklyChallenge(progress, today); await saveUsers(); return json(res, 201, { saved: true, progress, score, xp });
    }
    const authIp = clientIp(req);
    if (req.method === 'POST' && url.pathname === '/api/auth/google' && limited('google', authIp, 30, 15 * 60 * 1000)) return json(res, 429, { message: 'Сұрау тым көп. 15 минуттан кейін қайталап көріңіз.' });
    if (req.method === 'POST' && url.pathname === '/api/auth/register' && limited('register', authIp, 10, 15 * 60 * 1000)) return json(res, 429, { message: 'Тіркелу әрекеті тым көп. 15 минуттан кейін қайталап көріңіз.' });
    if (req.method === 'POST' && url.pathname === '/api/auth/reset-password' && limited('reset', authIp, 5, 15 * 60 * 1000)) return json(res, 429, { message: 'Парольді қалпына келтіру әрекеті тым көп. 15 минуттан кейін қайталап көріңіз.' });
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
      // Фаза 8: шақыру — екі жаққа да пайда, теріс пайдалануға қарсы шектеулер.
      // (күніне 5, жалпы 50; өзін шақыруға болмайды; қайта шақыру еленбейді)
      const invitedBy = String(body.ref || '').trim().toUpperCase().slice(0, 12);
      if (invitedBy) {
        const referral = applyReferral(userDb, {
          referrerCode: invitedBy,
          newUserSub: user.sub,
          today: todayInKazakhstan()
        });
        if (referral.ok) {
          // Жаңа оқушыға да сыйлық (теңгерімді ынталандыру).
          user.progress ||= blankProgress();
          user.progress.xp = (Number(user.progress.xp) || 0) + 20;
          log.info('referral.applied', { referrer: referral.referrer.sub, invited: user.sub, xp: referral.xp });
        } else {
          log.debug('referral.skipped', { reason: referral.reason });
        }
      }
      await saveUsers();
      return json(res, 201, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(SESSION_MS / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const ip = authIp;
      if (loginRateLimited(ip)) return json(res, 429, { message: 'Кіру әрекеті көп болды. 15 минуттан кейін қайталап көріңіз.' });
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
      const password = body.password;
      // Per-account limit as well, so a spoofed or rotating IP cannot brute-force one account.
      const emailRecord = emailAttempts.get(email);
      if (emailRecord && emailRecord.until > Date.now() && emailRecord.count >= 10) return json(res, 429, { message: 'Бұл аккаунтқа кіру әрекеті көп болды. 15 минуттан кейін қайталап көріңіз.' });
      const user = userByEmail(email);
      if (!user || typeof password !== 'string' || password.length > 128 || !await passwordMatches(password, user.passwordHash)) {
        failedLogin(ip);
        const rec = emailRecord && emailRecord.until > Date.now() ? emailRecord : { count: 0, until: Date.now() + 15 * 60 * 1000 };
        rec.count += 1; emailAttempts.set(email, rec);
        return json(res, 401, { message: 'Gmail немесе пароль қате.' });
      }
      loginAttempts.delete(ip); emailAttempts.delete(email);
      const remember = body.remember === true;
      const sessionMs = remember ? SESSION_MS * 3 : SESSION_MS;
      return json(res, 200, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(sessionMs / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/reset-password') {
      const body = await readBody(req);
      const identity = await verifiedGoogleUser(body.credential);
      const user = userDb.users[identity.sub];
      if (!user) return json(res, 404, { message: 'Бұл Gmail сайтта тіркелмеген. Алдымен тіркеліңіз.' });
      if (!passwordIsValid(body.password)) return json(res, 400, { message: 'Пароль кемінде 8 таңбадан тұруы керек.' });
      if (body.password !== body.passwordConfirm) return json(res, 400, { message: 'Екі пароль бірдей емес.' });
      user.passwordHash = await hashPassword(body.password);
      user.sessionVersion = (user.sessionVersion || 0) + 1; // invalidates every older session
      await saveUsers();
      return json(res, 200, { authenticated: true }, { 'Set-Cookie': cookieOptions(sessionFor(user), Math.floor(SESSION_MS / 1000)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout-all') {
      const current = getSession(req);
      if (!current) return json(res, 401, { message: 'Алдымен жүйеге кіріңіз.' });
      current.sessionVersion = (current.sessionVersion || 0) + 1;
      await saveUsers();
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieOptions('', 0) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': cookieOptions('', 0) });

    // ── Аккаунтты және барлық деректерді қатаң (hard) жою ──────────────
    // Қайта растау: пароль (бар болса) НЕМЕСЕ жаңа Google credential (sub сәйкес).
    // Бұл әрекет қайтарылмайды: жазба userDb-ден толық өшеді, cookie тазаланады.
    if (req.method === 'DELETE' && url.pathname === '/api/auth/account') {
      const current = getSession(req);
      if (!current) return json(res, 401, { message: 'Аккаунтты жою үшін жүйеге кіріңіз.' });
      if (limited('delete-account', authIp, 5, 15 * 60 * 1000)) {
        return json(res, 429, { message: 'Жою әрекеті тым көп. 15 минуттан кейін қайталап көріңіз.' });
      }
      const body = await readBody(req);
      if (body.confirm !== true) return fail(res, 400, 'Жоюды растау үшін confirm: true жіберіңіз.', { code: 'confirm' });

      // Растау 1: пароль.
      let verified = false;
      if (current.passwordHash) {
        if (typeof body.password === 'string' && body.password.length > 0 && body.password.length <= 128) {
          verified = await passwordMatches(body.password, current.passwordHash);
        }
      }
      // Растау 2: Google ID token (sub дәл сол болуы керек).
      if (!verified && typeof body.credential === 'string' && body.credential.length > 0) {
        try {
          const identity = await verifiedGoogleUser(body.credential);
          verified = identity.sub === current.sub;
        } catch { verified = false; }
      }
      if (!verified) {
        return fail(res, 401, 'Растау сәтсіз. Паролыңызды немесе Google аккаунтыңызды қайта енгізіңіз.', { code: 'reauth' });
      }

      const actor = { sub: current.sub, email: current.email };
      const ip = authIp;
      // Мұғалім болса, сыныптарындағы басқа оқушылардың жазбаларына тимейміз,
      // бірақ өз мүшеліктерімізбен тапсырмаларымызды тазалаймыз.
      deleteAccountData(current.sub);
      // Шақырған достарының referredBy сілтемесі үзіледі, олардың XP-і қалады.
      await saveUsers();
      await appendAudit(stateStore, { actor, ip, action: 'account.self_delete', target: current.sub, details: { email: current.email } });
      log.info('account.deleted', { sub: current.sub });
      // Cookie-ны өшіреміз: sessionVersion сақталатын орын жоқ болғандықтан, бос session.
      return json(res, 200, { deleted: true, message: 'Аккаунтыңыз және барлық деректеріңіз жойылды.' }, { 'Set-Cookie': cookieOptions('', 0) });
    }
    if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, url.pathname);
    return json(res, 404, { message: 'API жолы табылмады.' });
  } catch (error) {
    // 5xx қателерін Sentry-ге (бар болса) жібереміз және құрылымды логтаймыз.
    const status = Number(error?.status) || 500;
    log.error('request.failed', { status, url: req.url, method: req.method, ip: clientIp(req), error: errorInfo(error) });
    if (status >= 500) await captureException(error, { url: req.url, method: req.method });
    if (res.headersSent) { res.destroy(); return; }
    return sendError(res, error);
  }
});

// ── Telegram: күнделікті жіберу жоспарлаушысы ─────────────────────────────
// Күн сөзі — 09:00, еске салу — 19:00 (Asia/Almaty). Тек бір рет жіберілуі
// үшін соңғы жіберілген күн stateStore-да сақталады (қайта іске қосқанда
// қайталанбайды).
const TELEGRAM_SCHEDULE_KEY = 'telegram:lastSent';

async function telegramTick() {
  if (!telegramBot) return;
  const now = new Date();
  const day = todayInKazakhstan();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: BOT_SCHEDULE.timeZone, hour: '2-digit', hour12: false }).format(now));
  const minute = Number(new Intl.DateTimeFormat('en-GB', { timeZone: BOT_SCHEDULE.timeZone, minute: '2-digit' }).format(now));
  const totalMinutes = hour * 60 + minute;
  let sent = null;
  try {
    sent = (await stateStore.get(TELEGRAM_SCHEDULE_KEY)) || {};
  } catch { sent = {}; }
  const mark = async key => {
    sent[key] = day;
    try { await stateStore.set(TELEGRAM_SCHEDULE_KEY, sent); }
    catch (error) { log.warn('telegram.schedule.persist', { error: errorInfo(error) }); }
  };

  // Теңдік тексеруі терезеге төзімді: тик әр минут сайын келеді, бірақ
  // сервер ұйықтап қалса (Render free tier) минут өтіп кетуі мүмкін.
  const inWindow = (target, spanMinutes = 5) => totalMinutes >= target && totalMinutes < target + spanMinutes;
  const dailyTarget = BOT_SCHEDULE.dailyWord.hour * 60 + BOT_SCHEDULE.dailyWord.minute;
  const reminderTarget = BOT_SCHEDULE.reminder.hour * 60 + BOT_SCHEDULE.reminder.minute;

  if (inWindow(dailyTarget) && sent.dailyWord !== day) {
    const { word } = telegramDailyWord(day);
    if (word) {
      const result = await sendDailyWord(telegramApi, userDb, { day, word, siteUrl: telegramSiteUrl(), save: saveUsers });
      log.info('telegram.schedule.daily', result);
      await mark('dailyWord');
    }
  }
  if (inWindow(reminderTarget) && sent.reminder !== day) {
    const result = await sendDailyReminder(telegramApi, userDb, { day, siteUrl: telegramSiteUrl(), save: saveUsers });
    log.info('telegram.schedule.reminder', result);
    await mark('reminder');
  }
}

if (TELEGRAM_CONFIGURED) {
  // Бірінші тик 30 секундтан кейін (сервер көтерілсін), сосын әр минут сайын.
  setTimeout(() => {
    telegramTick().catch(error => log.warn('telegram.schedule.failed', { error: errorInfo(error) }));
  }, 30000).unref();
  setInterval(() => {
    telegramTick().catch(error => log.warn('telegram.schedule.failed', { error: errorInfo(error) }));
  }, 60 * 1000).unref();
}

server.listen(PORT, HOST, () => {
  console.log(`Шешен сөз сервері: http://${HOST}:${PORT}`);
  if (!GOOGLE_CLIENT_ID) console.log('Google кіруі бапталмаған: backend/.env ішіне GOOGLE_CLIENT_ID енгізіңіз.');
  if (COOKIE_SECRET.length < 32) console.warn('COOKIE_SECRET кемінде 32 таңба болуы керек; кіру сессиясы жұмыс істемейді.');
  if (TELEGRAM_CONFIGURED) {
    const webhookPath = '/api/telegram/webhook';
    console.log(`Telegram боты қосылды: ${webhookPath} (күн сөзі 09:00, еске салу 19:00 — Asia/Almaty)`);
    console.log('  домен бар болса:  node telegram-bot.js set-webhook https://zhaik.xyz');
    console.log('  домен жоқ болса:  node telegram-bot.js poll');
    if (!env.TELEGRAM_WEBHOOK_SECRET) console.warn('  ⚠️ TELEGRAM_WEBHOOK_SECRET бос — вебхук қосымша қорғаныссыз.');
  } else if (env.TELEGRAM_BOT_TOKEN) {
    console.warn('TELEGRAM_BOT_TOKEN пішімі дұрыс емес — бот іске қосылмады (күтілетін түрі: 123456789:AA...).');
  }
});


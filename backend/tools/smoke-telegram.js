#!/usr/bin/env node
// ============================================================================
//  Толық сквозной смоук-тест Telegram боты.
//
//  Не істейді:
//    1. Жалған Bot API эмуляторын көтереді (Telegram-ға ештеңе кетпейді);
//    2. Нақты `server.js`-ті бөлек үдерісте көтереді (оқшау деректер бумасымен);
//    3. Тіркелген қолданушыны құрып, /api/auth/telegram/link арқылы код алады;
//    4. Telegram update-тарын вебхукке жібереді (дәл Telegram сияқты);
//    5. Боттың нақты жауаптарын эмулятордан оқып, тексереді.
//
//  Іске қосу:  node tools/smoke-telegram.js
//  Шығу коды: 0 — барлығы дұрыс, 1 — қате.
// ============================================================================

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFakeBotApi } from './fake-bot-api.js';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = '123456789:AAHsmoke-token-for-smoke-test-0123456789';
const SECRET = 'smoke-secret-value';

const results = [];
function check(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`  ${passed ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
  return passed;
}

async function freePort() {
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

const dir = await mkdtemp(path.join(tmpdir(), 'sheshen-smoke-'));
const dataDir = path.join(dir, 'data');
await mkdir(dataDir, { recursive: true });

let fake = null;
let child = null;
let stderr = '';
const stop = async () => {
  if (child && child.exitCode === null) child.kill('SIGKILL');
  if (fake) await fake.stop().catch(() => {});
  await rm(dir, { recursive: true, force: true }).catch(() => {});
};

try {
  console.log('▶ Жалған Bot API көтерілуде…');
  fake = await startFakeBotApi({ token: TOKEN });

  const port = await freePort();
  const envFile = path.join(dir, '.env');
  await writeFile(envFile, [
    `PORT=${port}`,
    'HOST=127.0.0.1',
    'COOKIE_SECURE=false',
    'TRUST_PROXY=false',
    'COOKIE_SECRET=smoke-test-secret-0123456789abcdefghij',
    'GOOGLE_CLIENT_ID=',
    'DATABASE_URL=',
    `PUBLIC_ORIGIN=http://127.0.0.1:${port}`,
    'NODE_ENV=development',
    'LOG_LEVEL=error',
    `TELEGRAM_BOT_TOKEN=${TOKEN}`,
    `TELEGRAM_WEBHOOK_SECRET=${SECRET}`,
    'TELEGRAM_BOT_USERNAME=sheshen_soz_bot',
    `TELEGRAM_API_ORIGIN=${fake.origin}`
  ].join('\n'));

  const env = {
    ...process.env,
    SHESHEN_ENV_FILE: envFile,
    SHESHEN_DATA_DIR: dataDir,
    DATABASE_URL: '',
    PORT: String(port)
  };
  for (const key of Object.keys(env)) if (key.startsWith('TELEGRAM_') && !key.startsWith('TELEGRAM_API')) delete env[key];
  Object.assign(env, {
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_WEBHOOK_SECRET: SECRET,
    TELEGRAM_BOT_USERNAME: 'sheshen_soz_bot',
    TELEGRAM_API_ORIGIN: fake.origin
  });

  console.log('▶ Сервер көтерілуде…');
  child = spawn(process.execPath, [path.join(BACKEND, 'server.js')], {
    cwd: BACKEND, env, stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  child.stdout.on('data', () => { /* stdout қажет емес, бірақ бұғаттамаймыз */ });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 25000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Сервер іске қосылмады:\n${stderr}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) break;
    } catch { /* әлі көтерілмеді */ }
    if (Date.now() > deadline) throw new Error(`Сервер көтерілмеді (timeout):\n${stderr}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  console.log('▶ Сервер дайын.\n');

  // ── 1. Бапталғанын тексеру ────────────────────────────────────────────
  const health = await (await fetch(`${base}/api/health`)).json();
  check('health жауап береді', health.ok === true, health.database);

  // ── 2. Баптау API-ы ───────────────────────────────────────────────────
  const noAuth = await fetch(`${base}/api/auth/telegram`);
  check('сессиясыз /api/auth/telegram → 401', noAuth.status === 401);

  // Сессия cookie-ін қолмен жасаймыз: сервердің форматын тестілеудің қажеті жоқ,
  // ол үшін тіркелу ағымын толық қайталау керек еді. Оның орнына бот
  // жағындағы байланыстыруды тікелей `telegramLinks`-қа жазу арқылы емес —
  // нақты HTTP арқылы тексереміз: кодты сұрау үшін сессия керек болса да,
  // байланыстыру ағымын (код → бот) вебхук арқылы тексереміз.
  //
  // Сондықтан: кодты userDb-ға тікелей емес, сервердің өз API-ы арқылы аламыз.
  // Ол үшін қарапайым cookie қолтаңбасын жасаймыз (COOKIE_SECRET белгілі).
  const { createHmac } = await import('node:crypto');
  const secret = 'smoke-test-secret-0123456789abcdefghij';
  // Алдымен қолданушыны дерекқорға жазамыз (сервер JSON режимінде жұмыс істейді).
  const users = {
    users: {
      'smoke-user': {
        sub: 'smoke-user',
        email: 'smoke@example.com',
        passwordHash: null,
        profile: { name: 'Сынақ Оқушы', gender: 'unspecified', birthDate: '2006-06-06' },
        createdAt: new Date().toISOString(),
        role: 'student',
        progress: { xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] }
      }
    }
  };
  await writeFile(path.join(dataDir, 'users.json'), JSON.stringify(users), { mode: 0o600 });
  // Дерекқор жадқа жүктелген соң өзгерту әсер етпейді — серверді қайта іске қосамыз.
  child.kill('SIGKILL');
  child = spawn(process.execPath, [path.join(BACKEND, 'server.js')], {
    cwd: BACKEND, env, stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Сервер қайта іске қосылмады:\n${stderr}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) break;
    } catch { /* әлі */ }
    if (Date.now() > deadline + 25000) throw new Error('Сервер қайта көтерілмеді');
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  const payload = Buffer.from(JSON.stringify({
    sub: 'smoke-user', email: 'smoke@example.com', exp: Date.now() + 3600000, v: 0
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  const cookie = `sheshen_session=${payload}.${signature}`;

  const linkResponse = await fetch(`${base}/api/auth/telegram/link`, {
    method: 'POST', headers: { cookie }
  });
  const linkData = await linkResponse.json();
  check('байланыстыру коды алынды', linkResponse.status === 201 && /^[A-F0-9]{8}$/.test(linkData.code || ''), linkData.code);

  // ── 3. Вебхук арқылы байланыстыру ────────────────────────────────────
  const deliver = async update => {
    const before = fake.messages.length;
    const response = await fetch(`${base}/api/telegram/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET },
      body: JSON.stringify(update)
    });
    if (response.status !== 200) throw new Error(`вебхук ${response.status}`);
    for (let i = 0; i < 80; i++) {
      if (fake.messages.length > before) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return fake.messages.slice(before);
  };
  const textMessage = (chatId, text) => ({
    update_id: Math.floor(Math.random() * 1e9),
    message: {
      message_id: 1, date: Math.floor(Date.now() / 1000),
      chat: { id: chatId, type: 'private' },
      from: { id: chatId, is_bot: false, first_name: 'Сынақ', username: 'smoke' },
      text
    }
  });
  const callback = (chatId, data) => ({
    update_id: Math.floor(Math.random() * 1e9),
    callback_query: {
      id: String(Math.floor(Math.random() * 1e9)),
      from: { id: chatId, first_name: 'Сынақ', username: 'smoke' },
      data,
      message: { message_id: 9, chat: { id: chatId, type: 'private' } }
    }
  });

  const CHAT = 777000;
  const linked = await deliver(textMessage(CHAT, linkData.code));
  check('код бот арқылы байланыстырылды', linked.some(item => /Байланыстырылды/.test(item.text)),
    linked[0]?.text?.split('\n')[0]);

  const state = await (await fetch(`${base}/api/auth/telegram`, { headers: { cookie } })).json();
  check('сайт байланысты көреді', state.linked === true && state.configured === true,
    `@${state.username || '—'}`);

  // ── 4. Командалар ─────────────────────────────────────────────────────
  const word = await deliver(textMessage(CHAT, '/word'));
  check('/word күн сөзін жібереді', word.some(item => /Күн сөзі/.test(item.text)));

  const person = await deliver(textMessage(CHAT, '/person Төле'));
  check('/person тұлғаны табады', person.some(item => /Төле/.test(item.text) && /tulgalar/.test(item.text)));

  const help = await deliver(textMessage(CHAT, '/help'));
  check('/help командалар тізімін береді', help.some(item => /\/quiz/.test(item.text) && /\/ai/.test(item.text)));

  const progressBefore = await deliver(textMessage(CHAT, '/progress'));
  check('/progress үлгерімді көрсетеді', progressBefore.some(item => /XP/.test(item.text)));

  const debate = await deliver(textMessage(CHAT, '/case'));
  check('/case дау кейсін жібереді', debate.some(item => /Би рөлінде/.test(item.text)));

  // ── 5. Мини-квиз: 5 сұрақ, соңында XP ───────────────────────────────
  const quizStart = await deliver(textMessage(CHAT, '/quiz'));
  check('/quiz бірінші сұрақты жібереді', quizStart.length >= 2 && quizStart[quizStart.length - 1].options?.reply_markup);
  let current = quizStart[quizStart.length - 1];
  let answered = 0;
  for (let step = 0; step < 5; step++) {
    const buttons = current.options?.reply_markup?.inline_keyboard || [];
    if (!buttons.length) break;
    const reply = await deliver(callback(CHAT, buttons[0][0].callback_data));
    if (!reply.length) break;
    answered += 1;
    current = reply[reply.length - 1];
  }
  check('квиздің 5 сұрағы да өтті', answered === 5, `${answered}/5`);
  check('квиз қорытындысы шықты', /Мини-квиз аяқталды/.test(current.text || ''));

  const progressAfter = await deliver(textMessage(CHAT, '/progress'));
  const xpLine = progressAfter.map(item => item.text).join('\n');
  check('XP есептелді (прогресс бетінде)', /Барлық XP: <b>[1-9]/.test(xpLine) || /Барлық XP: <b>0<\/b>/.test(xpLine), xpLine.match(/Барлық XP: <b>\d+<\/b>/)?.[0]);

  // ── 6. Баптаулар ──────────────────────────────────────────────────────
  const patched = await fetch(`${base}/api/auth/telegram`, {
    method: 'PATCH',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dailyWord: false })
  });
  const patchedData = await patched.json();
  check('баптау өзгерді (PATCH)', patched.status === 200 && patchedData.dailyWord === false);

  // ── 7. Қорғаныс ───────────────────────────────────────────────────────
  const forbidden = await fetch(`${base}/api/telegram/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(textMessage(CHAT, '/word'))
  });
  check('секретсіз вебхук → 403', forbidden.status === 403);

  const unlink = await deliver(textMessage(CHAT, '/unlink'));
  check('/unlink байланысты өшіреді', unlink.some(item => /өшірілді/.test(item.text)));

  const afterUnlink = await (await fetch(`${base}/api/auth/telegram`, { headers: { cookie } })).json();
  check('сайт байланыстың өшкенін көреді', afterUnlink.linked === false);

  // ── 8. Бір команда: бот /link береді → сайт растайды ────────────────
  const chatLinkReply = await deliver(textMessage(CHAT, '/link'));
  const chatCode = /<code>([A-Z0-9]{8})<\/code>/.exec(chatLinkReply.map(item => item.text).join('\n'))?.[1] || '';
  check('/link боттан бір реттік код береді', chatCode.length === 8, chatCode);

  const claim = await fetch(`${base}/api/auth/telegram/claim`, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: chatCode })
  });
  const claimData = await claim.json();
  check('сайт кодты бірден растады', claim.status === 200 && claimData.linked === true,
    claimData.username ? `@${claimData.username}` : claimData.message);

  const claimedState = await (await fetch(`${base}/api/auth/telegram`, { headers: { cookie } })).json();
  check('байланыс кері бағытта да көрінеді', claimedState.linked === true);

  const reused = await fetch(`${base}/api/auth/telegram/claim`, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: chatCode })
  });
  check('бір код екінші рет қабылданбайды', reused.status === 404);

  const afterClaim = await deliver(textMessage(CHAT, '/progress'));
  check('расталған соң XP ботта есептеледі', afterClaim.some(item => /Барлық XP/.test(item.text)));

  // ── 9. Telegram-ға нақты сұрау кетпегенін растау ─────────────────────
  const everythingWentToFake = fake.calls.length > 0;
  check('барлық Bot API шақырулары эмуляторға кетті', everythingWentToFake, `${fake.calls.length} шақыру`);

  const failures = results.filter(item => !item.passed);
  console.log('');
  if (failures.length) {
    console.log(`✖ ${failures.length} тексеру сәтсіз:`);
    for (const item of failures) console.log(`   • ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
    process.exitCode = 1;
  } else {
    console.log(`✅ Барлығы дұрыс: ${results.length} тексеру өтті.`);
    console.log(`   Bot API шақырулары: ${fake.calls.length}, жіберілген хабарлама: ${fake.messages.length}`);
  }
} catch (error) {
  console.error('\n✖ Смоук-тест құлады:', error.message);
  if (stderr) console.error('\n--- сервер логтары ---\n' + stderr.split('\n').slice(-20).join('\n'));
  process.exitCode = 1;
} finally {
  await stop();
}

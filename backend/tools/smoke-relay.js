#!/usr/bin/env node
// ============================================================================
//  `telegram-bot.js poll` релесінің сквозной сынағы.
//
//  Тексеретін: реле Telegram-нан (эмулятордан) update алады, оны сервердің
//  `/api/telegram/webhook` жолына дұрыс тақырыптармен жібереді, ал сервер
//  бот арқылы жауап қайтарады. Яғни доменсіз (жергілікті) режим толық
//  жұмыс істейтінін растаймыз.
// ============================================================================

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFakeBotApi } from './fake-bot-api.js';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = '987654321:AAHrelay-token-for-relay-test-0123456789';
const SECRET = 'relay-secret-value';

const results = [];
const check = (name, passed, detail = '') => {
  results.push({ name, passed, detail });
  console.log(`  ${passed ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
};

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

const dir = await mkdtemp(path.join(tmpdir(), 'sheshen-relay-'));
const dataDir = path.join(dir, 'data');
await mkdir(dataDir, { recursive: true });

let fake = null;
let server = null;
let relay = null;
const cleanup = async () => {
  if (relay && relay.exitCode === null) relay.kill('SIGKILL');
  if (server && server.exitCode === null) server.kill('SIGKILL');
  if (fake) await fake.stop().catch(() => {});
  await rm(dir, { recursive: true, force: true }).catch(() => {});
};

try {
  console.log('▶ Жалған Bot API…');
  fake = await startFakeBotApi({ token: TOKEN });
  const port = await freePort();

  const envFile = path.join(dir, '.env');
  await writeFile(envFile, [
    `PORT=${port}`,
    'HOST=127.0.0.1',
    'COOKIE_SECURE=false',
    'TRUST_PROXY=false',
    'COOKIE_SECRET=relay-test-secret-0123456789abcdefghij',
    'GOOGLE_CLIENT_ID=',
    'DATABASE_URL=',
    `PUBLIC_ORIGIN=http://127.0.0.1:${port}`,
    'NODE_ENV=development',
    'LOG_LEVEL=error',
    `TELEGRAM_BOT_TOKEN=${TOKEN}`,
    `TELEGRAM_WEBHOOK_SECRET=${SECRET}`,
    'TELEGRAM_BOT_USERNAME=sheshen_soz_bot',
    `TELEGRAM_API_ORIGIN=${fake.origin}`,
    `TELEGRAM_LOCAL_TARGET=http://127.0.0.1:${port}`
  ].join('\n'));

  const baseEnv = { ...process.env, SHESHEN_ENV_FILE: envFile, SHESHEN_DATA_DIR: dataDir, PORT: String(port) };
  for (const key of Object.keys(baseEnv)) if (key.startsWith('TELEGRAM_')) delete baseEnv[key];
  Object.assign(baseEnv, {
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_WEBHOOK_SECRET: SECRET,
    TELEGRAM_BOT_USERNAME: 'sheshen_soz_bot',
    TELEGRAM_API_ORIGIN: fake.origin,
    TELEGRAM_LOCAL_TARGET: `http://127.0.0.1:${port}`
  });

  console.log('▶ Сервер…');
  server = spawn(process.execPath, [path.join(BACKEND, 'server.js')], {
    cwd: BACKEND, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverErr = '';
  server.stderr.on('data', chunk => { serverErr += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 25000;
  for (;;) {
    if (server.exitCode !== null) throw new Error(`Сервер іске қосылмады:\n${serverErr}`);
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* әлі */ }
    if (Date.now() > deadline) throw new Error('Сервер timeout');
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  check('сервер көтерілді', true);

  console.log('▶ Реле (telegram-bot.js poll)…');
  relay = spawn(process.execPath, [path.join(BACKEND, 'telegram-bot.js'), 'poll', '--target', base], {
    cwd: BACKEND, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe']
  });
  let relayErr = '';
  relay.stdout.on('data', () => { /* оқимыз да, бұғаттамаймыз */ });
  relay.stderr.on('data', chunk => { relayErr += chunk.toString(); });

  // Реленің бірінші getUpdates шақыруын күтеміз.
  let pollStarted = false;
  for (let i = 0; i < 100; i++) {
    if (fake.callsOf('getUpdates').length > 0) { pollStarted = true; break; }
    if (relay.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  check('реле polling бастады', pollStarted, relayErr.slice(0, 120));
  check('реле вебхукті өшірді (409 болмау үшін)', fake.callsOf('deleteWebhook').length > 0);

  // Енді кіріс update қосамыз — реле оны серверге жеткізуі керек.
  fake.pushUpdate({
    update_id: 7001,
    message: {
      message_id: 1, date: Math.floor(Date.now() / 1000),
      chat: { id: 123456, type: 'private' },
      from: { id: 123456, is_bot: false, first_name: 'Реле', username: 'relayuser' },
      text: '/word'
    }
  });

  let botReplied = false;
  for (let i = 0; i < 150; i++) {
    if (fake.messages.some(item => /Күн сөзі/.test(item.text))) { botReplied = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  check('реле update-ты серверге жеткізді', botReplied, botReplied ? '' : relayErr.slice(0, 200));

  if (botReplied) {
    const message = fake.messages.find(item => /Күн сөзі/.test(item.text));
    check('бот дәл сол чатқа жауап берді', String(message.chatId) === '123456');
  }

  const failures = results.filter(item => !item.passed);
  console.log('');
  if (failures.length) {
    console.log(`✖ ${failures.length} тексеру сәтсіз`);
    process.exitCode = 1;
  } else {
    console.log(`✅ Реле режимі дұрыс жұмыс істейді (${results.length} тексеру).`);
  }
} catch (error) {
  console.error('\n✖ Реле сынағы құлады:', error.message);
  process.exitCode = 1;
} finally {
  await cleanup();
}

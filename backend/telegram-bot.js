#!/usr/bin/env node
// ============================================================================
//  «Шешен сөз» Telegram боты — long polling релесі.
//
//  Не үшін керек: өндірісте (Render) Telegram вебхукті сервердің өзіне
//  жібереді — қосымша үдеріс қажет емес. Ал домен/HTTPS жоқ жерде (жергілікті
//  компьютер, жабық желі) Telegram вебхук жібере алмайды. Сонда осы реле
//  көмектеседі: ол Telegram-нан update-тарды long polling арқылы алады да,
//  қауіпсіз қосымшаның `POST /api/telegram/webhook` жолына қайта жібереді.
//
//  МАҢЫЗДЫ: бұл реле ЕШБІР деректі сақтамайды. Барлық күй (байланыс,
//  мини-квиз, үлгерім) серверде — сол себепті вебхук режимімен бірдей жұмыс
//  істейді және екі режимді ауыстырғанда дерек бұзылмайды.
//
//  Қолдану:
//    node telegram-bot.js poll                         # әдепкі: http://127.0.0.1:3000
//    node telegram-bot.js poll --target http://127.0.0.1:3100
//    node telegram-bot.js set-webhook https://zhaik.xyz
//    node telegram-bot.js delete-webhook
//    node telegram-bot.js info
// ============================================================================

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTelegramApi, isValidBotToken, redactToken } from './src/services/telegram-api.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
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

const args = process.argv.slice(2);
const mode = (args[0] || 'poll').toLowerCase();
const option = name => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

await loadEnv();
const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
if (!TOKEN) fail('TELEGRAM_BOT_TOKEN орнатылмаған. backend/.env файлына @BotFather-ден алынған токенді қосыңыз.');
if (!isValidBotToken(TOKEN)) fail('TELEGRAM_BOT_TOKEN пішімі дұрыс емес (күтілетін түрі: 123456789:AA...).');

// TELEGRAM_API_ORIGIN — тек жергілікті эмулятормен сынау үшін (әдепкі: api.telegram.org).
const API_ORIGIN = /^https?:\/\//i.test(String(process.env.TELEGRAM_API_ORIGIN || ''))
  ? String(process.env.TELEGRAM_API_ORIGIN).replace(/\/+$/, '')
  : undefined;
const api = createTelegramApi({
  token: TOKEN,
  ...(API_ORIGIN ? { origin: API_ORIGIN } : {})
});
if (API_ORIGIN) console.log(`⚠️  Эмулятор режимі: ${API_ORIGIN} (Telegram-ға сұрау кетпейді)`);

const SECRET = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
const TARGET = String(option('target') || process.env.TELEGRAM_LOCAL_TARGET || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/+$/, '');

/** Update-ты жергілікті серверге жібереді. */
async function forward(update) {
  const headers = { 'Content-Type': 'application/json' };
  if (SECRET) headers['X-Telegram-Bot-Api-Secret-Token'] = SECRET;
  const response = await fetch(`${TARGET}/api/telegram/webhook`, {
    method: 'POST',
    headers,
    body: JSON.stringify(update),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`сервер ${response.status}: ${text.slice(0, 200)}`);
  }
  return response;
}

async function runPolling() {
  const me = await api.getMe();
  if (!me.ok) fail(`Токен қабылданбады: ${me.description}`);
  const botName = me.result?.username || 'бот';
  // Long polling тек вебхук өшірілгенде жұмыс істейді (әйтпесе Telegram 409 қатесін береді).
  await api.deleteWebhook();
  console.log(`🤖 @${botName} — long polling режимі`);
  console.log(`   сервер: ${TARGET}/api/telegram/webhook`);
  console.log('   тоқтату: Ctrl+C\n');

  let offset = 0;
  let failures = 0;
  let stopping = false;
  const stop = signal => {
    stopping = true;
    console.log(`\n⏹ ${signal} алынды, тоқтап жатыр…`);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));

  while (!stopping) {
    const response = await api.getUpdates(offset, { timeout: 25 });
    if (!response.ok) {
      if (response.error === 'rate_limited') {
        const wait = (response.retryAfter || 3) * 1000;
        console.warn(`⚠️  Telegram шегі: ${wait / 1000}с күту`);
        await new Promise(resolve => setTimeout(resolve, wait));
        continue;
      }
      failures += 1;
      const wait = Math.min(30000, 1000 * 2 ** Math.min(failures, 5));
      console.warn(`⚠️  getUpdates қатесі (${redactToken(response.description || response.error)}). ${wait / 1000}с кейін қайталаймын.`);
      await new Promise(resolve => setTimeout(resolve, wait));
      continue;
    }
    failures = 0;
    const updates = Array.isArray(response.result) ? response.result : [];
    for (const update of updates) {
      if (stopping) break;
      offset = Math.max(offset, Number(update.update_id) + 1);
      try {
        await forward(update);
        const kind = update.message
          ? `message /${String(update.message.text || '').split(/\s+/)[0] || '—'}`
          : update.callback_query ? `callback ${update.callback_query.data || '—'}` : 'update';
        console.log(`  ↪ #${update.update_id} ${kind}`);
      } catch (error) {
        console.warn(`  ✗ #${update.update_id} жіберілмеді: ${error.message}`);
      }
    }
  }
  console.log('Тоқтатылды.');
}

async function runSetWebhook(target) {
  if (!target || !/^https:\/\//i.test(target)) {
    fail('HTTPS домен керек: node telegram-bot.js set-webhook https://zhaik.xyz');
  }
  const url = `${target.replace(/\/+$/, '')}/api/telegram/webhook`;
  if (!SECRET) {
    console.warn('⚠️  TELEGRAM_WEBHOOK_SECRET бос — вебхук қосымша қорғаныссыз болады.');
  }
  const result = await api.setWebhook(url, SECRET || undefined);
  if (!result.ok) fail(`Вебхук орнатылмады: ${result.description}`);
  console.log(`✓ Вебхук орнатылды: ${url}`);
  const info = await api.getWebhookInfo();
  if (info.ok) console.log(`  күйі: ${JSON.stringify(info.result)}`);
}

async function runDeleteWebhook() {
  const result = await api.deleteWebhook();
  if (!result.ok) fail(`Вебхук өшірілмеді: ${result.description}`);
  console.log('✓ Вебхук өшірілді (endpoint енді қолданылмайды).');
}

async function runInfo() {
  const me = await api.getMe();
  if (!me.ok) fail(`Токен қабылданбады: ${me.description}`);
  console.log(`Бот: @${me.result.username} (id: ${me.result.id}, аты: ${me.result.first_name})`);
  const info = await api.getWebhookInfo();
  if (info.ok) {
    const state = info.result.url ? `орнатылған → ${info.result.url}` : 'өшірілген (long polling мүмкін)';
    console.log(`Вебхук: ${state}`);
    if (info.result.last_error_message) console.log(`Соңғы қате: ${info.result.last_error_message}`);
  }
}

switch (mode) {
  case 'poll':
    await runPolling();
    break;
  case 'set-webhook':
    await runSetWebhook(args[1] || process.env.PUBLIC_ORIGIN);
    break;
  case 'delete-webhook':
    await runDeleteWebhook();
    break;
  case 'info':
    await runInfo();
    break;
  default:
    console.log([
      'Қолдану:',
      '  node telegram-bot.js poll [--target http://127.0.0.1:3000]',
      '  node telegram-bot.js set-webhook https://zhaik.xyz',
      '  node telegram-bot.js delete-webhook',
      '  node telegram-bot.js info'
    ].join('\n'));
    process.exit(mode === 'help' || mode === '--help' ? 0 : 1);
}

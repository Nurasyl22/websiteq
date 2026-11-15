// ============================================================================
//  Telegram: бот → сайт байланыстыру (`/link` командасы) тесттері.
//
//  Екі қабат:
//    1) таза функциялар (telegram-link.js) — желісіз;
//    2) сквозной ағым: бот код береді → сайттағы claim оны қабылдайды.
//
//  МАҢЫЗДЫ: нақты api.telegram.org-қа сұрау жіберілмейді.
// ============================================================================
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { startFakeBotApi } from '../tools/fake-bot-api.js';
import {
  createChatLinkCode, consumeChatLinkCode, linkTelegramAccount,
  normalizeTelegramCode, pruneChatLinkCodes, CHAT_LINK_CODE_TTL_MS
} from '../src/services/telegram-link.js';
import { createTelegramBot, chatLinkText } from '../src/services/telegram-service.js';
import { blankProgress } from '../src/models/user.js';

const TOKEN = '123456789:AAHlink-token-for-tests-only-0123456789';
const SECRET = 'link-test-webhook-secret';

/** Жалған Bot API (желіге шықпайды). */
function fakeApi() {
  const calls = [];
  const record = (method, ...args) => {
    calls.push({ method, args });
    return Promise.resolve({ ok: true, result: { message_id: calls.length } });
  };
  return {
    calls,
    callsOf: method => calls.filter(call => call.method === method),
    lastText: () => {
      const messages = calls.filter(call => call.method === 'sendMessage');
      return messages.length ? messages[messages.length - 1].args[1] : '';
    },
    texts: () => calls.filter(call => call.method === 'sendMessage').map(call => call.args[1]),
    sendMessage: (chatId, text, options) => record('sendMessage', chatId, text, options),
    editMessageText: (...args) => record('editMessageText', ...args),
    answerCallbackQuery: (...args) => record('answerCallbackQuery', ...args),
    sendChatAction: (...args) => record('sendChatAction', ...args),
    getMe: () => record('getMe')
  };
}

const messageUpdate = (chatId, text, from = {}) => ({
  update_id: Math.floor(Math.random() * 1e9),
  message: {
    message_id: 1,
    date: Math.floor(Date.now() / 1000),
    chat: { id: chatId, type: 'private' },
    from: { id: chatId, is_bot: false, first_name: 'Тест', username: 'tester', ...from },
    text
  }
});

// ── 1. Таза функциялар ────────────────────────────────────────────────────

describe('Telegram /link: таза функциялар', () => {
  test('код пішімі: 8 таңба, шатасатын әріптер жоқ', () => {
    for (let i = 0; i < 50; i++) {
      const entry = createChatLinkCode({ chatId: 42 });
      assert.match(entry.code, /^[A-HJ-NP-Z2-9]{8}$/, `код: ${entry.code}`);
      assert.equal(entry.chatId, '42');
      assert.equal(entry.expiresAt - entry.createdAt, CHAT_LINK_CODE_TTL_MS);
    }
  });

  test('кодтар қайталанбайды (1000 дана)', () => {
    const seen = new Set();
    for (let i = 0; i < 1000; i++) seen.add(createChatLinkCode({ chatId: i }).code);
    assert.equal(seen.size, 1000);
  });

  test('енгізілген кодты қалыпқа келтіреді', () => {
    assert.equal(normalizeTelegramCode(' k7m2-qx9b '), 'K7M2QX9B');
    assert.equal(normalizeTelegramCode('k 7 m 2'), 'K7M2');
    assert.equal(normalizeTelegramCode(undefined), '');
    assert.equal(normalizeTelegramCode('!!!'), '');
  });

  test('код бір рет қолданылады', () => {
    const userDb = {};
    const entry = createChatLinkCode({ chatId: 7 });
    userDb.telegramChatCodes = { [entry.code]: entry };
    const first = consumeChatLinkCode(userDb, entry.code);
    assert.equal(first.ok, true);
    assert.equal(first.entry.chatId, '7');
    // Екінші рет — жоқ.
    assert.deepEqual(consumeChatLinkCode(userDb, entry.code), { ok: false, reason: 'unknown' });
    assert.equal(userDb.telegramChatCodes[entry.code], undefined);
  });

  test('мерзімі өткен код қабылданбайды және өшіріледі', () => {
    const userDb = {};
    const entry = createChatLinkCode({ chatId: 7 }, { now: Date.now() - CHAT_LINK_CODE_TTL_MS - 1000 });
    userDb.telegramChatCodes = { [entry.code]: entry };
    assert.deepEqual(consumeChatLinkCode(userDb, entry.code), { ok: false, reason: 'expired' });
    assert.equal(userDb.telegramChatCodes[entry.code], undefined);
  });

  test('бос код — missing', () => {
    const userDb = { telegramChatCodes: {} };
    assert.deepEqual(consumeChatLinkCode(userDb, '   '), { ok: false, reason: 'missing' });
  });

  test('мерзімі өткен кодтар жиналып тазаланады', () => {
    const now = Date.now();
    const fresh = createChatLinkCode({ chatId: 1 }, { now });
    const stale = createChatLinkCode({ chatId: 2 }, { now: now - CHAT_LINK_CODE_TTL_MS - 1 });
    const userDb = { telegramChatCodes: { [fresh.code]: fresh, [stale.code]: stale } };
    assert.equal(pruneChatLinkCodes(userDb, { now }), 1);
    assert.deepEqual(Object.keys(userDb.telegramChatCodes), [fresh.code]);
  });

  test('бір чат — бір аккаунт: жаңа байланыс ескісін тазалайды', () => {
    const userDb = { users: { u1: {}, u2: {} } };
    linkTelegramAccount(userDb, { sub: 'u1', chatId: 100, username: 'first' });
    assert.equal(userDb.telegramLinks.u1.chatId, '100');
    linkTelegramAccount(userDb, { sub: 'u2', chatId: 100, username: 'second' });
    assert.equal(userDb.telegramLinks.u1, undefined, 'ескі байланыс өшуі керек');
    assert.equal(userDb.telegramLinks.u2.username, 'second');
    // Баптаулар сақталады.
    userDb.telegramLinks.u2.dailyWord = false;
    linkTelegramAccount(userDb, { sub: 'u2', chatId: 100 });
    assert.equal(userDb.telegramLinks.u2.dailyWord, false);
  });

  test('CALLBACK/мәтін пішіміндегі код мәтіні сілтемені қамтиды', () => {
    const text = chatLinkText({ code: 'K7M2QX9B', siteUrl: 'https://example.test' });
    assert.ok(text.includes('K7M2QX9B'));
    assert.ok(text.includes('https://example.test/telegram.html?link=K7M2QX9B'));
  });
});

// ── 2. Бот: /link командасы ───────────────────────────────────────────────

describe('Telegram /link: бот командасы', () => {
  const makeBot = (userDb = { users: {} }) => {
    const api = fakeApi();
    let saved = 0;
    const bot = createTelegramBot({
      api, userDb, saveUsers: async () => { saved += 1; },
      content: {}, today: () => '2026-01-15', siteUrl: 'https://example.test'
    });
    return { api, bot, userDb, saves: () => saved };
  };

  test('/link код жасап, чатқа жібереді', async () => {
    const { api, bot, userDb, saves } = makeBot();
    const result = await bot.handleUpdate(messageUpdate(555, '/link'));
    assert.equal(result.kind, 'chat_code');
    const codes = Object.keys(userDb.telegramChatCodes || {});
    assert.equal(codes.length, 1);
    const entry = userDb.telegramChatCodes[codes[0]];
    assert.equal(entry.chatId, '555');
    assert.equal(entry.username, 'tester');
    assert.ok(api.lastText().includes(codes[0]), 'код мәтінде көрінуі керек');
    assert.ok(api.lastText().includes('telegram.html?link='), 'сайт сілтемесі болуы керек');
    assert.ok(saves() >= 1, 'код сақталуы керек');
  });

  test('/link байланысқан чатқа екінші код бермейді', async () => {
    const userDb = {
      users: { u1: { sub: 'u1', profile: { name: 'Аида' } } },
      telegramLinks: { u1: { chatId: '777', username: 'tester' } }
    };
    const { api, bot } = makeBot(userDb);
    const result = await bot.handleUpdate(messageUpdate(777, '/link'));
    assert.equal(result.kind, 'already_linked');
    assert.match(api.lastText(), /Аида/);
    assert.equal(userDb.telegramChatCodes, undefined, 'код жасалмауы керек');
  });

  test('/link бірнеше рет шақырса — ескі мерзімсіз кодтар тазаланады', async () => {
    const { bot, userDb } = makeBot();
    await bot.handleUpdate(messageUpdate(900, '/link'));
    await bot.handleUpdate(messageUpdate(901, '/link'));
    await bot.handleUpdate(messageUpdate(902, '/link'));
    const codes = Object.values(userDb.telegramChatCodes);
    assert.equal(codes.length, 3);
    // Ескі кодтар жарамды күйінде қалады (мерзімі өтпеген).
    for (const entry of codes) assert.ok(entry.expiresAt > Date.now());
  });

  test('/unlink кейін /link қайтадан код береді', async () => {
    const userDb = {
      users: { u1: { sub: 'u1', progress: blankProgress() } },
      telegramLinks: { u1: { chatId: '888', username: 'tester' } }
    };
    const { bot } = makeBot(userDb);
    await bot.handleUpdate(messageUpdate(888, '/unlink'));
    assert.equal(userDb.telegramLinks.u1, undefined);
    const again = await bot.handleUpdate(messageUpdate(888, '/link'));
    assert.equal(again.kind, 'chat_code');
  });
});

// ── 3. Сквозной: бот → сайт ──────────────────────────────────────────────

describe('Telegram /link: сквозной (бот код береді → сайт растайды)', () => {
  let server;
  let fake;
  let passwordHash;

  before(async () => {
    fake = await startFakeBotApi({ token: TOKEN });
    passwordHash = await hashPasswordForTest('link-pass-12345');
    server = await startServer({
      users: {
        g1: {
          sub: 'g1', email: 'g1@example.com', passwordHash, role: 'student',
          profile: { name: 'Аида', gender: 'unspecified', birthDate: '2005-05-05' },
          createdAt: new Date().toISOString(), progress: blankProgress()
        }
      },
      extraEnv: {
        TELEGRAM_BOT_TOKEN: TOKEN,
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_USERNAME: 'sheshen_soz_bot',
        TELEGRAM_API_ORIGIN: fake.origin
      }
    });
  });

  after(async () => {
    if (server) await server.stop();
    if (fake) await fake.stop();
  });

  const login = async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/login', {
      method: 'POST', body: { email: 'g1@example.com', password: 'link-pass-12345' }
    });
    assert.equal(status, 200);
    return client;
  };

  /** Вебхукке хабарлама жіберіп, боттың жауабын күтеді. */
  const deliver = async update => {
    const before = fake.messages.length;
    const client = makeClient(server.base);
    const posted = await client.request('/api/telegram/webhook', {
      method: 'POST', body: update,
      headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET }
    });
    assert.equal(posted.status, 200);
    for (let i = 0; i < 60; i++) {
      if (fake.messages.length > before) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return fake.messages.slice(before);
  };

  /** Боттан код алып қайтарады. */
  const codeFromBot = async chatId => {
    const replies = await deliver(messageUpdate(chatId, '/link'));
    assert.ok(replies.length >= 1, 'бот код жіберуі керек');
    const match = /<code>([A-Z0-9]{8})<\/code>/.exec(replies[0].text || '');
    assert.ok(match, `код табылмады: ${replies[0].text}`);
    return match[1];
  };

  test('бір команда: /link → кодты сайтқа енгізу → байланыс орнайды', async () => {
    const client = await login();
    const code = await codeFromBot(7001);
    const claimed = await client.request('/api/auth/telegram/claim', { method: 'POST', body: { code } });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.data.linked, true);
    assert.equal(claimed.data.username, 'tester');
    const state = (await client.request('/api/auth/telegram')).data;
    assert.equal(state.linked, true);
    assert.equal(state.configured, true);
    // Код бір реттік: қайталау — 404.
    const again = await client.request('/api/auth/telegram/claim', { method: 'POST', body: { code } });
    assert.equal(again.status, 404);
  });

  test('байланысқан соң XP ботта есептеледі', async () => {
    // Алдыңғы тестте g1 чат 7001-ге байланысқан.
    const replies = await deliver(messageUpdate(7001, '/progress'));
    assert.match(replies[0].text, /Барлық XP/);
    // Байланысқан пайдаланушы үшін /link енді код бермейді.
    const already = await deliver(messageUpdate(7001, '/link'));
    assert.match(already[0].text, /байланысқан/i);
  });

  test('бос немесе белгісіз код түсінікті қате қайтарады', async () => {
    const client = await login();
    const empty = await client.request('/api/auth/telegram/claim', { method: 'POST', body: { code: '   ' } });
    assert.equal(empty.status, 404);
    assert.equal(empty.data.code, 'missing');
    const unknown = await client.request('/api/auth/telegram/claim', { method: 'POST', body: { code: 'ZZZZZZZZ' } });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.data.code, 'unknown');
  });

  test('сессиясыз растау мүмкін емес', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/api/auth/telegram/claim', { method: 'POST', body: { code: 'ABCDEFGH' } });
    assert.equal(response.status, 401);
  });

  test('сайттан алынған код ботқа жіберілгенде де байланысады (ескі әдіс сақталды)', async () => {
    const client = await login();
    const link = await client.request('/api/auth/telegram/link', { method: 'POST' });
    assert.equal(link.status, 201);
    const replies = await deliver(messageUpdate(7003, link.data.code));
    assert.match(replies[0].text, /Байланыстырылды/);
    const state = (await client.request('/api/auth/telegram')).data;
    assert.equal(state.linked, true);
  });
});

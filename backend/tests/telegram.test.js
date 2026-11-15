// ============================================================================
//  Telegram бот тесттері.
//
//  Екі қабат:
//    1) таза функциялар мен createTelegramBot — желіссіз, жалған Bot API-мен;
//    2) HTTP деңгейі — вебхук қорғанысы, баптаулар API-ы.
//
//  МАҢЫЗДЫ: тесттер нақты Telegram-ға сұрау жібермейді. Барлық Bot API
//  шақырулары жергілікті `fakeApi` ішінде жазылып қалады.
// ============================================================================
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { startFakeBotApi } from '../tools/fake-bot-api.js';
import {
  rankForXp, parseCommand, parseClock, findPerson, formatDailyWord, formatProgress,
  formatHelp, formatPerson, formatDebateCase, applyQuizReward,
  createTelegramBot, mainMenuKeyboard, quizKeyboard, sendLongMessage,
  publicQuizQuestion
} from '../src/services/telegram-service.js';
import { escapeHtml, chunkText, redactToken, isValidBotToken } from '../src/services/telegram-api.js';
import { blankProgress } from '../src/models/user.js';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readContent = async name => JSON.parse(await readFile(path.join(BACKEND, 'content', name), 'utf8'));

const TOKEN = '123456789:AAHfake-token-for-tests-only-0123456789';
const SECRET = 'test-webhook-secret';

/** Жалған Bot API: барлық шақыруларды жадыда жазады. */
function fakeApi({ failWith = null } = {}) {
  const calls = [];
  const record = (method, ...args) => {
    calls.push({ method, args });
    if (failWith && failWith.method === method) return Promise.resolve({ ok: false, error: 'api_error', errorCode: failWith.code || 400, description: 'fake failure' });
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

const messageUpdate = (chatId, text, extra = {}) => ({
  update_id: Math.floor(Math.random() * 1e9),
  message: {
    message_id: 1,
    date: Math.floor(Date.now() / 1000),
    chat: { id: chatId, type: 'private' },
    from: { id: chatId, is_bot: false, first_name: 'Тест', username: 'tester' },
    text,
    ...extra
  }
});

const callbackUpdate = (chatId, data) => ({
  update_id: Math.floor(Math.random() * 1e9),
  callback_query: {
    id: String(Math.floor(Math.random() * 1e9)),
    from: { id: chatId, first_name: 'Тест', username: 'tester' },
    data,
    message: { message_id: 5, chat: { id: chatId, type: 'private' } }
  }
});

// ── 1. Таза функциялар ────────────────────────────────────────────────────

describe('Telegram бот: таза функциялар', () => {
  test('дәреже есебі сайтпен бірдей', () => {
    assert.equal(rankForXp(0).name, 'Шәкірт');
    assert.equal(rankForXp(49).name, 'Шәкірт');
    assert.equal(rankForXp(50).name, 'Ізденуші');
    assert.equal(rankForXp(170).name, 'Білгір');
    assert.equal(rankForXp(390).name, 'Би');
    assert.equal(rankForXp(710).name, 'Шешен');
    // Келесі дәрежеге дейінгі қашықтық дұрыс.
    assert.equal(rankForXp(0).remaining, 50);
    assert.equal(rankForXp(50).remaining, 120);
    assert.equal(rankForXp(660).remaining, 50);
  });

  test('команданы бөліп оқиды (@bot_name қосымшасымен)', () => {
    assert.deepEqual(parseCommand('/word'), { command: 'word', argument: '' });
    assert.deepEqual(parseCommand('/ai Дау деген не?'), { command: 'ai', argument: 'Дау деген не?' });
    assert.deepEqual(parseCommand('/help@sheshen_soz_bot'), { command: 'help', argument: '' });
    assert.equal(parseCommand('сәлем'), null);
    assert.equal(parseCommand(''), null);
  });

  test('сағат пішімін тексереді', () => {
    assert.equal(parseClock('09:00'), 540);
    assert.equal(parseClock('19:30'), 1170);
    assert.equal(parseClock('24:00'), null);
    assert.equal(parseClock('9:5'), null);
    assert.equal(parseClock(''), null);
  });

  test('HTML экранирование қауіпсіз', () => {
    assert.equal(escapeHtml('<b>&</b>'), '&lt;b&gt;&amp;&lt;/b&gt;');
    assert.equal(escapeHtml(undefined), '');
  });

  test('тұлғаны аты, slug және ішінара аты бойынша табады', async () => {
    const people = await readContent('people.json');
    assert.equal(findPerson(people, 'Төле би')?.slug, 'tole-bi');
    assert.equal(findPerson(people, 'tole-bi')?.slug, 'tole-bi');
    assert.equal(findPerson(people, 'Төле')?.slug, 'tole-bi');
    assert.equal(findPerson(people, 'мұндай адам жоқ'), null);
    assert.equal(findPerson(people, ''), null);
  });

  test('күн сөзі мәтінінде автор мен сілтеме бар', async () => {
    const quotes = await readContent('quotes.json');
    const text = formatDailyWord({ day: '2026-01-15', word: quotes[0] });
    assert.match(text, /Күн сөзі/);
    assert.ok(text.includes(quotes[0].text));
    assert.ok(text.includes(quotes[0].author));
    assert.match(text, /jinak\.html/);
  });

  test('күн сөзі болмаса түсінікті мәтін', () => {
    assert.match(formatDailyWord({ day: '2026-01-15', word: null }), /табылмады/);
  });

  test('үлгерім есебі XP, streak және дәрежені көрсетеді', () => {
    const progress = { ...blankProgress(), xp: 200, streak: 4, dailyXp: 30, best: 9, completed: [{ id: 'x' }] };
    const text = formatProgress(progress);
    // 200 XP → «Білгір» (170), келесі «Би» (390) — 190 XP қалды.
    assert.match(text, /Білгір/);
    assert.match(text, /200/);
    assert.match(text, /190 XP қалды/);
    assert.match(text, /🔥 Күн қатары: 4/);
    assert.match(text, /9\/10/);
  });

  test('үлгерім байланыспаған чатқа /link кеңесін береді', () => {
    const text = formatProgress(null, { linked: false });
    assert.match(text, /\/link/);
  });

  test('көмек мәтінінде барлық командалар бар', () => {
    const text = formatHelp({ linked: true });
    for (const command of ['/word', '/quiz', '/case', '/person', '/progress', '/ai', '/settings', '/link', '/unlink', '/help']) {
      assert.ok(text.includes(command), `${command} жоқ`);
    }
  });

  test('тұлға карточкасында профиль сілтемесі бар', async () => {
    const people = await readContent('people.json');
    const text = formatPerson(people[0]);
    assert.ok(text.includes(`/tulgalar/${people[0].slug}/index.html`));
    assert.ok(text.includes(people[0].name));
    assert.match(formatPerson(null), /табылмады/);
  });

  test('дау кейсінің мәтінінде екі тарап та бар', async () => {
    const cases = await readContent('debate-cases.json');
    const text = formatDebateCase(cases[0]);
    assert.ok(text.includes(cases[0].title));
    assert.ok(text.includes(cases[0].sideA.who));
    assert.ok(text.includes(cases[0].sideB.who));
  });

  test('мини-квиз сұрағы дұрыс жауапты ЖІБЕРМЕЙДІ', async () => {
    const questions = await readContent('game-questions.json');
    const answers = await readContent('game-answers.json');
    const question = questions[0];
    const payload = publicQuizQuestion(question, 0, 5);
    const serialized = JSON.stringify(payload) + JSON.stringify(quizKeyboard(question));
    assert.equal(serialized.includes('"answer"'), false);
    // Дұрыс жауаптың нұсқа id-і текст ішінде болмауы керек (тек индекстер жіберіледі).
    assert.equal(serialized.includes(`"${answers[question.id]}"`), false);
  });

  test('батырма деректері callback_data шегіне (64 байт) сыйяды', async () => {
    const questions = await readContent('game-questions.json');
    for (const question of questions.slice(0, 50)) {
      for (const row of quizKeyboard(question).inline_keyboard) {
        for (const button of row) {
          assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64, `тыйым: ${button.callback_data}`);
        }
      }
    }
  });

  test('бот токенінің пішімі тексеріледі', () => {
    assert.equal(isValidBotToken(TOKEN), true);
    assert.equal(isValidBotToken('қысқа'), false);
    assert.equal(isValidBotToken('123:abc'), false);
    assert.equal(isValidBotToken(''), false);
  });

  test('токен лог мәтінінен жасырылады', () => {
    const redacted = redactToken(`https://api.telegram.org/bot${TOKEN}/getMe сәтсіз`);
    assert.equal(redacted.includes(TOKEN), false);
    assert.ok(redacted.includes('<telegram-token>'));
  });

  test('ұзын мәтін 4096 таңбаға бөлінеді', () => {
    const text = Array.from({ length: 400 }, () => 'сөз ').join('');
    const parts = chunkText(text, 1000);
    assert.ok(parts.length > 1);
    for (const part of parts) assert.ok(part.length <= 1000);
    assert.equal(parts.join(' ').replace(/\s+/g, ' ').trim(), text.replace(/\s+/g, ' ').trim());
  });

  test('ұзын хабарлама бірнеше бөлікпен жіберіледі', async () => {
    const api = fakeApi();
    const result = await sendLongMessage(api, 42, 'x'.repeat(9000));
    assert.equal(result.ok, true);
    assert.ok(result.sent >= 3);
    assert.equal(api.callsOf('sendMessage').length, result.sent);
  });

  test('байланыстыру: код 15 минуттан кейін жарамсыз', async () => {
    const userDb = { users: { sub1: { sub: 'sub1', email: 'a@example.com', profile: { name: 'Аида' } } } };
    userDb.telegramCodes = { EXPIRED1: { code: 'EXPIRED1', userId: 'sub1', createdAt: 0, expiresAt: Date.now() - 1000 } };
    const api = fakeApi();
    const bot = createTelegramBot({
      api, userDb, content: {}, today: () => '2026-01-15', siteUrl: 'https://example.test'
    });
    const result = await bot.handleUpdate(messageUpdate(100, 'EXPIRED1'));
    assert.equal(result.kind, 'link_failed');
    assert.match(api.lastText(), /уақыты өтті/);
    assert.equal(userDb.telegramLinks, undefined);
    // Мерзімі өткен код жойылады.
    assert.equal(userDb.telegramCodes.EXPIRED1, undefined);
  });

  test('байланыстыру: жарамды код аккаунтқа қосады', async () => {
    const userDb = {
      users: { sub1: { sub: 'sub1', email: 'a@example.com', profile: { name: 'Аида' } } },
      telegramCodes: { CODE1234: { code: 'CODE1234', userId: 'sub1', createdAt: Date.now(), expiresAt: Date.now() + 60000 } }
    };
    const api = fakeApi();
    let saved = 0;
    const bot = createTelegramBot({
      api, userDb, saveUsers: async () => { saved += 1; }, content: {}, today: () => '2026-01-15', siteUrl: 'https://example.test'
    });
    const result = await bot.handleUpdate(messageUpdate(555, 'CODE1234'));
    assert.equal(result.kind, 'linked');
    assert.equal(userDb.telegramLinks.sub1.chatId, '555');
    assert.equal(userDb.telegramLinks.sub1.dailyWord, true);
    assert.equal(userDb.telegramCodes.CODE1234, undefined);
    assert.equal(saved, 1);
    // /start арқылы да байланыстыру мүмкін.
    const bot2 = createTelegramBot({ api, userDb, content: {}, today: () => '2026-01-15' });
    assert.equal(bot2.accountByChat(555)?.sub, 'sub1');
  });

  test('мини-квиз: 5 сұрақ, дұрыс жауаптар серверде тексеріледі', async () => {
    const [gameQuestions, gameAnswers, users] = await Promise.all([
      readContent('game-questions.json'),
      readContent('game-answers.json'),
      Promise.resolve({ u1: { sub: 'u1', email: 'u1@example.com', progress: blankProgress() } })
    ]);
    const userDb = { users, telegramLinks: { u1: { chatId: '777', dailyWord: true, reminders: true } }, telegramCodes: {} };
    const api = fakeApi();
    const bot = createTelegramBot({
      api, userDb, content: { gameQuestions, gameAnswers }, today: () => '2026-01-15'
    });
    await bot.handleUpdate(messageUpdate(777, '/quiz'));
    const session = bot.state.sessions.get('777');
    assert.ok(session);
    assert.equal(session.ids.length, 5);

    // Әр сұраққа дұрыс жауап береміз (индекс арқылы).
    let answered = 0;
    for (let i = 0; i < 5; i++) {
      const question = gameQuestions.find(item => item.id === session.ids[i]);
      const correctIndex = question.options.findIndex(option => option.id === gameAnswers[question.id]);
      await bot.handleUpdate(callbackUpdate(777, `qa:${question.id}:${correctIndex}`));
      answered += 1;
    }
    assert.equal(answered, 5);
    assert.equal(bot.state.sessions.has('777'), false, 'квиз аяқталған соң сессия өшуі керек');
    // XP есептелді: 5 дұрыс × 5 XP.
    assert.equal(userDb.users.u1.progress.xp, 25);
    assert.equal(userDb.users.u1.progress.done['quiz:2026-01-15:bot'], '2026-01-15');
    assert.equal(userDb.users.u1.progress.streak, 1);
  });

  test('мини-квиз: қате жауап XP қоспайды', async () => {
    const gameQuestions = await readContent('game-questions.json');
    const gameAnswers = await readContent('game-answers.json');
    const userDb = { users: { u1: { sub: 'u1', progress: blankProgress() } }, telegramLinks: {}, telegramCodes: {} };
    const api = fakeApi();
    const bot = createTelegramBot({
      api, userDb, content: { gameQuestions, gameAnswers }, today: () => '2026-01-16'
    });
    await bot.handleUpdate(messageUpdate(888, '/quiz'));
    const session = bot.state.sessions.get('888');
    for (let i = 0; i < 5; i++) {
      const question = gameQuestions.find(item => item.id === session.ids[i]);
      const correctIndex = question.options.findIndex(option => option.id === gameAnswers[question.id]);
      const wrongIndex = (correctIndex + 1) % question.options.length;
      await bot.handleUpdate(callbackUpdate(888, `qa:${question.id}:${wrongIndex}`));
    }
    assert.equal(userDb.users.u1.progress.xp, 0);
    assert.equal(userDb.users.u1.progress.best, 0);
    const texts = api.texts().join('\n');
    assert.match(texts, /Дұрыс жауап/);
  });

  test('күнделікті шек: бір күнде екінші квиз XP қоспайды', async () => {
    const gameQuestions = await readContent('game-questions.json');
    const gameAnswers = await readContent('game-answers.json');
    const userDb = {
      users: { u1: { sub: 'u1', progress: { ...blankProgress(), done: { 'quiz:2026-01-17:bot': '2026-01-17' } } } },
      telegramLinks: { u1: { chatId: '999' } }
    };
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb, content: { gameQuestions, gameAnswers }, today: () => '2026-01-17' });
    await bot.handleUpdate(messageUpdate(999, '/quiz'));
    assert.equal(bot.state.sessions.has('999'), false, 'бүгін орындалған квиз қайта басталмауы керек');
    assert.match(api.lastText(), /Бүгінгі мини-квизді орындадыңыз/);
  });

  test('applyQuizReward күндік XP шегін сақтайды', () => {
    const user = { progress: { ...blankProgress(), xp: 300, dailyXp: 145, dailyXpDate: '2026-01-18' } };
    const result = applyQuizReward(user, { today: '2026-01-18', score: 5 });
    assert.equal(result.xp, 5, 'тек 150-ге дейінгі қалдық беріледі');
    assert.equal(user.progress.xp, 305);
    // Екінші рет сол күні — қайталанбайды.
    const second = applyQuizReward(user, { today: '2026-01-18', score: 5 });
    assert.equal(second.alreadyDone, true);
    assert.equal(second.xp, 0);
    assert.equal(user.progress.xp, 305);
  });

  test('қате команда түсінікті жауап береді', async () => {
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15' });
    const result = await bot.handleUpdate(messageUpdate(1, '/bilmeymin'));
    assert.equal(result.kind, 'unknown_command');
    assert.match(api.lastText(), /\/help/);
  });

  test('топтық чатта бот жұмыс істемейді', async () => {
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15' });
    const result = await bot.handleUpdate({
      update_id: 1,
      message: { chat: { id: -100, type: 'group' }, from: { id: 5 }, text: '/start' }
    });
    assert.equal(result.kind, 'group_rejected');
    assert.equal(api.callsOf('sendMessage').length, 1);
  });

  test('басқа боттың хабарламасы еленбейді', async () => {
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15' });
    const result = await bot.handleUpdate(messageUpdate(3, '/start', { from: { id: 3, is_bot: true } }));
    assert.equal(result.handled, false);
    assert.equal(api.calls.length, 0);
  });

  test('rate limit: минутына 20-дан кейін шектейді', async () => {
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15' });
    let limited = false;
    for (let i = 0; i < 30; i++) {
      const result = await bot.handleUpdate(messageUpdate(4242, '/help'));
      if (result.kind === 'rate_limited') { limited = true; break; }
    }
    assert.equal(limited, true, 'шектеу іске қосылуы керек');
  });

  test('баптау: еске салуды қосу/өшіру', async () => {
    const userDb = {
      users: { u1: { sub: 'u1', progress: blankProgress() } },
      telegramLinks: { u1: { chatId: '321', username: 'tester', dailyWord: true, reminders: true } }
    };
    const api = fakeApi();
    let saved = 0;
    const bot = createTelegramBot({ api, userDb, saveUsers: async () => { saved += 1; }, content: {}, today: () => '2026-01-15' });
    await bot.handleUpdate(callbackUpdate(321, 'pref:reminders'));
    assert.equal(userDb.telegramLinks.u1.reminders, false);
    assert.equal(saved, 1);
    await bot.handleUpdate(callbackUpdate(321, 'pref:reminders'));
    assert.equal(userDb.telegramLinks.u1.reminders, true);
  });

  test('байланысты өшіру баптаудан да, командадан да жұмыс істейді', async () => {
    const userDb = {
      users: { u1: { sub: 'u1', progress: blankProgress() } },
      telegramLinks: { u1: { chatId: '654', reminders: true, dailyWord: true } }
    };
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb, content: {}, today: () => '2026-01-15' });
    await bot.handleUpdate(callbackUpdate(654, 'unlink'));
    assert.equal(userDb.telegramLinks.u1, undefined);
  });

  test('AI: сұрақ жіберіледі, модерация бұғаттайды', async () => {
    const api = fakeApi();
    const asked = [];
    const bot = createTelegramBot({
      api,
      userDb: { users: {} },
      content: {},
      today: () => '2026-01-15',
      ai: {
        ready: () => true,
        ask: async prompt => { asked.push(prompt); return 'Жауап: ' + prompt; },
        moderate: text => ({ blocked: text.includes('бомба') }),
        blockMessage: 'Бұл сұраққа жауап бере алмаймын.',
        isAboutSelf: () => false
      }
    });
    await bot.handleUpdate(messageUpdate(70, '/ai Дау кезінде дәлел қалай келтіреді?'));
    assert.equal(asked.length, 1);
    assert.match(api.lastText(), /Жауап:/);
    await bot.handleUpdate(messageUpdate(71, '/ai бомба жасау'));
    assert.match(api.lastText(), /жауап бере алмаймын/);
    assert.equal(asked.length, 1, 'бұғатталған сұрақ AI-ға бармауы керек');
  });

  test('AI қосылмаса түсінікті хабарлама', async () => {
    const api = fakeApi();
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15', ai: null });
    await bot.handleUpdate(messageUpdate(72, '/ai сұрақ'));
    assert.match(api.lastText(), /қолжетімсіз/);
  });

  test('мәзір батырмаларының callback_data 64 байттан аспайды', () => {
    for (const row of mainMenuKeyboard().inline_keyboard) {
      for (const button of row) {
        assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64);
        assert.ok(button.text.length > 0);
      }
    }
  });

  test('Бот API қатесі квизді бұзбайды (хабарлама жіберілмесе де)', async () => {
    const api = fakeApi({ failWith: { method: 'sendMessage', code: 403 } });
    const bot = createTelegramBot({ api, userDb: { users: {} }, content: {}, today: () => '2026-01-15' });
    // Қате жауап — exception емес, { ok: false } болып қайтады.
    const result = await bot.handleUpdate(messageUpdate(80, '/help'));
    assert.equal(result.handled, true);
  });
});

// ── 2. HTTP деңгейі (сквозной: update → сервер → жалған Bot API) ──────────

describe('Telegram бот: HTTP деңгейі', () => {
  let server;
  let fake;
  let passwordHash;

  before(async () => {
    // ЖЕЛІ: нақты api.telegram.org-қа сұрау жіберілмейді — локальды эмулятор.
    fake = await startFakeBotApi({ token: TOKEN });
    passwordHash = await hashPasswordForTest('telegram-pass-123');
    server = await startServer({
      users: {
        g1: {
          sub: 'g1', email: 'g1@example.com', passwordHash, role: 'student',
          profile: { name: 'Аида', gender: 'unspecified', birthDate: '2005-05-05' },
          createdAt: new Date().toISOString(), progress: blankProgress(), refCode: 'INVITE1'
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
      method: 'POST', body: { email: 'g1@example.com', password: 'telegram-pass-123' }
    });
    assert.equal(status, 200);
    return client;
  };

  /** Хабарламаны вебхукке жіберіп, боттың жауабын күтеді. */
  const deliver = async update => {
    const before = fake.messages.length;
    const client = makeClient(server.base);
    const posted = await client.request('/api/telegram/webhook', {
      method: 'POST', body: update,
      headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET }
    });
    assert.equal(posted.status, 200);
    // Вебхук асинхронды өңдейді: жауап пайда болғанша күтеміз.
    for (let i = 0; i < 60; i++) {
      if (fake.messages.length > before) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return fake.messages.slice(before);
  };

  test('health: бот бапталған', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/health');
    assert.equal(status, 200);
    assert.equal(data.ok, true);
  });

  test('байланыстыру коды қайтарылады (токен орнатылған)', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/telegram/link', { method: 'POST' });
    assert.equal(status, 201);
    assert.match(data.code, /^[A-F0-9]{8}$/);
    assert.ok(data.botUrl.includes('t.me/sheshen_soz_bot'));
    assert.ok(data.expiresAt > Date.now());
  });

  test('вебхук: секрет тақырыбы жоқ сұрау қабылданбайды', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/telegram/webhook', {
      method: 'POST', body: messageUpdate(1, '/help')
    });
    assert.equal(status, 403);
  });

  test('вебхук: дұрыс секретпен 200 қайтарады және бот жауап береді', async () => {
    const replies = await deliver(messageUpdate(9001, '/help'));
    assert.equal(replies.length >= 1, true, 'бот жауап жіберуі керек');
    assert.match(replies[0].text, /Шешен сөз/);
    // Bot API-ға шынымен sendMessage барды ма?
    assert.ok(fake.callsOf('sendMessage').length >= 1);
  });

  test('сквозной: /word күн сөзін жібереді', async () => {
    const replies = await deliver(messageUpdate(9002, '/word'));
    assert.ok(replies.length >= 1);
    assert.match(replies[0].text, /Күн сөзі/);
    assert.ok(replies[0].text.includes('jinak.html'));
  });

  test('сквозной: /person тұлға карточкасын жібереді', async () => {
    const replies = await deliver(messageUpdate(9003, '/person Төле'));
    assert.ok(replies.length >= 1);
    assert.match(replies[0].text, /Төле/);
    assert.ok(replies[0].text.includes('/tulgalar/tole-bi/index.html'));
  });

  test('сквозной: мини-квиз ағымы (батырмалар → жауап → нәтиже)', async () => {
    const chatId = 9004;
    const replies = await deliver(messageUpdate(chatId, '/quiz'));
    assert.ok(replies.length >= 2, 'кіріспе мен бірінші сұрақ керек');
    const first = replies[replies.length - 1];
    assert.ok(first.options.reply_markup?.inline_keyboard?.length > 0, 'нұсқа батырмалары жоқ');

    // Әр қадамда соңғы сұрақтың батырмасын басамыз — 5 сұрақ өтуі керек.
    let answered = 0;
    let lastMessage = first;
    for (let step = 0; step < 5; step++) {
      const buttons = lastMessage.options.reply_markup?.inline_keyboard || [];
      assert.ok(buttons.length > 0, `сұрақ ${step + 1} батырмалары жоқ`);
      // Бірінші нұсқаны таңдаймыз (дұрыс па, қате ме — маңызды емес).
      const after = await deliver(callbackUpdate(chatId, buttons[0][0].callback_data));
      assert.ok(after.length >= 1, `сұрақ ${step + 1} жауабы жоқ`);
      answered += 1;
      lastMessage = after[after.length - 1];
    }
    assert.equal(answered, 5);
    // Соңғы хабарлама — қорытынды есеп.
    assert.match(lastMessage.text, /Мини-квиз аяқталды/);
    assert.match(lastMessage.text, /\/10|5\b|\d\/5/);
  });

  test('баптауларды сақтау (PATCH) және оқу', async () => {
    const client = await login();
    const link = await client.request('/api/auth/telegram/link', { method: 'POST' });
    assert.equal(link.status, 201);
    // Байланыс жоқ күйде баптауды өзгерту 404 қайтарады.
    const missing = await client.request('/api/auth/telegram', { method: 'PATCH', body: { dailyWord: false } });
    assert.equal(missing.status, 404);
    // Вебхук арқылы кодты жіберіп байланыстырамыз.
    const replies = await deliver(messageUpdate(4321, link.data.code));
    assert.ok(replies.length >= 1);
    assert.match(replies[0].text, /Байланыстырылды/);
    const state = (await client.request('/api/auth/telegram')).data;
    assert.equal(state.configured, true);
    assert.equal(state.linked, true);
    assert.equal(state.dailyWord, true);
    // Баптауды өзгертеміз.
    const patched = await client.request('/api/auth/telegram', { method: 'PATCH', body: { dailyWord: false } });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.dailyWord, false);
    assert.equal(patched.data.reminders, true);
    // Байланысты өшіреміз.
    const removed = await client.request('/api/auth/telegram', { method: 'DELETE' });
    assert.equal(removed.status, 200);
    assert.equal((await client.request('/api/auth/telegram')).data.linked, false);
  });

  test('вебхук түсініксіз денеде де серверді құлатпайды', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/telegram/webhook', {
      method: 'POST', body: { nonsense: true },
      headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET }
    });
    assert.equal(status, 200);
  });

  test('Bot API қатесі болса да вебхук 200 қайтарады (Telegram қайта жібермесін)', async () => {
    fake.failNext('sendMessage', 403);
    const before = fake.messages.length;
    const client = makeClient(server.base);
    const { status } = await client.request('/api/telegram/webhook', {
      method: 'POST', body: messageUpdate(9100, '/help'),
      headers: { 'X-Telegram-Bot-Api-Secret-Token': SECRET }
    });
    assert.equal(status, 200);
    // Сервер тірі ме?
    const health = await client.request('/api/health');
    assert.equal(health.status, 200);
    assert.equal(fake.messages.length, before, 'қате жауап хабарлама ретінде сақталмауы керек');
  });
});

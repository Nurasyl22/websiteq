// Жоспарлаушыны тексеру: баптауларды сақтау және өшкен чатты тазалау.
import { readFileSync } from 'node:fs';
const read = f => JSON.parse(readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8'));
const svc = await import('../src/services/telegram-service.js');
const { startFakeBotApi } = await import('./fake-bot-api.js');
const { createTelegramApi } = await import('../src/services/telegram-api.js');

const TOKEN = '111111111:AAHschedule-token-for-tests-0123456789';
const fake = await startFakeBotApi({ token: TOKEN });
const api = createTelegramApi({ token: TOKEN, origin: fake.origin });
const quotes = read('quotes.json');
const day = '2026-11-15';
const word = quotes[Math.floor(new Date(day + 'T00:00:00.000Z').getTime() / 86400000) % quotes.length];

const userDb = {
  users: {
    u1: { sub: 'u1', progress: { done: {} } },
    u2: { sub: 'u2', progress: { done: {} } },
    u3: { sub: 'u3', progress: { done: { 'daily:2026-11-15': '2026-11-15' } } }
  },
  telegramLinks: {
    u1: { chatId: '101', dailyWord: true, reminders: true },
    u2: { chatId: '102', dailyWord: false, reminders: true },
    u3: { chatId: '103', dailyWord: true, reminders: true }
  }
};

const r1 = await svc.sendDailyWord(api, userDb, { day, word });
console.log('күн сөзі:', JSON.stringify(r1), '| күтілетін sent=2 (u2 өшірген) →', r1.sent === 2 ? 'OK' : 'FAIL');

fake.reset();
const r2 = await svc.sendDailyReminder(api, userDb, { day });
// u1 мен u2 еске салуды алады (u2 тек күн сөзін өшірген), u3 бүгін орындаған — өткізіледі.
console.log('еске салу:', JSON.stringify(r2), '| күтілетін sent=2 (u3 бүгін орындаған) →', r2.sent === 2 ? 'OK' : 'FAIL');

fake.reset();
fake.failNext('sendMessage', 403, { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' });
let saved = 0;
const r3 = await svc.sendDailyWord(api, userDb, { day, word, save: async () => { saved += 1; } });
console.log('403 өңдеу:', JSON.stringify(r3), '| қалған байланыс:', Object.keys(userDb.telegramLinks).join(','), '| save:', saved,
  '→', (saved === 1 && !userDb.telegramLinks.u1 && userDb.telegramLinks.u2 && userDb.telegramLinks.u3) ? 'OK' : 'FAIL');

await fake.stop();

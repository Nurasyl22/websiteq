// ============================================================================
//  Telegram аккаунтын сайт аккаунтына байланыстыру — ортақ ережелер.
//
//  Екі бағыт та осы модульге сүйенеді:
//    1) САЙТ → БОТ: сайт код жасайды (`createTelegramCode`, growth-service.js),
//       қолданушы оны ботқа жібереді (telegram-service.js `linkAccount`);
//    2) БОТ → САЙТ: қолданушы ботқа `/link` деп жазады, бот чатқа байланысқан
//       код жасайды (`createChatLinkCode`), ал сайттағы кірген пайдаланушы
//       оны `/api/auth/telegram/claim` арқылы растайды (`consumeChatLinkCode`).
//
//  Ереже бір: бір чат — бір аккаунт. Жаңа байланыс сол чаттағы ескі
//  байланысты тазалайды. Бұл модуль I/O жасамайды — сақтауды шақырушы
//  (`saveUsers()`) өзі атқарады, сол себепті желісіз тесттеуге ыңғайлы.
// ============================================================================

import { randomInt } from 'node:crypto';

/** Боттан алынған кодтың жарамдылық мерзімі (сайттағы кодпен бірдей). */
export const CHAT_LINK_CODE_TTL_MS = 15 * 60 * 1000;
/** Код ұзындығы: 8 таңба — ~32^8 = 1.1 трлн комбинация. */
export const CHAT_LINK_CODE_LENGTH = 8;
/** Код әліпбиі: 0/O, 1/I сияқты шатасатын таңбалар алынып тасталған. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Кодты салыстыруға дайындайды: әріптер үлкен, бос орын мен дефис жойылады. */
export function normalizeTelegramCode(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

/**
 * Бот жағынан чатқа байланысқан бір реттік код жасайды.
 * Код `userDb.telegramChatCodes` ішінде сақталады (чат идентификаторымен бірге).
 */
export function createChatLinkCode({ chatId, username = null, firstName = null }, { now = Date.now(), ttlMs = CHAT_LINK_CODE_TTL_MS } = {}) {
  let code = '';
  for (let i = 0; i < CHAT_LINK_CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return {
    code,
    chatId: String(chatId),
    username: username ? String(username).slice(0, 64) : null,
    firstName: firstName ? String(firstName).slice(0, 64) : null,
    createdAt: now,
    expiresAt: now + ttlMs
  };
}

/**
 * Байланысты жазады (немесе жаңартады). Бір чат — бір аккаунт ережесін
 * қолданады: сол чатқа бұрын байланысқан басқа аккаунттың жазбасы өшеді.
 *
 * @param {object} userDb        жадтағы қолданушы құжаты (`telegramLinks` осында)
 * @param {{sub:string, chatId:string|number, username?:string|null, firstName?:string|null, now?:Date}} identity
 * @returns {object} жазылған байланыс жазбасы
 */
export function linkTelegramAccount(userDb, { sub, chatId, username = null, firstName = null, now = new Date() }) {
  const owner = String(sub || '');
  if (!owner) throw new Error('Байланыстыру үшін аккаунт идентификаторы қажет.');
  const chat = String(chatId || '');
  if (!chat) throw new Error('Байланыстыру үшін чат идентификаторы қажет.');
  userDb.telegramLinks ||= {};
  const links = userDb.telegramLinks;
  for (const [otherSub, link] of Object.entries(links)) {
    if (link && String(link.chatId) === chat && otherSub !== owner) delete links[otherSub];
  }
  const existing = links[owner] || {};
  links[owner] = {
    ...existing,
    chatId: chat,
    userId: owner,
    username: username ? String(username) : existing.username || null,
    firstName: firstName ? String(firstName) : existing.firstName || null,
    linkedAt: existing.linkedAt || now.toISOString(),
    dailyWord: existing.dailyWord !== false,
    reminders: existing.reminders !== false
  };
  return links[owner];
}

/**
 * Боттан алынған кодты бір рет қолданып, иесін қайтарады.
 * Код сәтті болса да, мерзімі өткен болса да жойылады — қайталап
 * болжауға мүмкіндік қалмайды.
 *
 * @returns {{ok:true, entry:object} | {ok:false, reason:'missing'|'unknown'|'expired'}}
 */
export function consumeChatLinkCode(userDb, rawCode, { now = Date.now() } = {}) {
  const codes = userDb.telegramChatCodes || {};
  const key = normalizeTelegramCode(rawCode);
  if (!key) return { ok: false, reason: 'missing' };
  const entry = codes[key];
  if (!entry) return { ok: false, reason: 'unknown' };
  delete codes[key];
  if (!entry.chatId || Number(entry.expiresAt) <= now) return { ok: false, reason: 'expired' };
  return { ok: true, entry };
}

/** Мерзімі өткен чат кодтарын тазалайды (шексіз өсуге жол бермейді). */
export function pruneChatLinkCodes(userDb, { now = Date.now() } = {}) {
  const codes = userDb.telegramChatCodes;
  if (!codes) return 0;
  let removed = 0;
  for (const [code, entry] of Object.entries(codes)) {
    if (!entry || Number(entry.expiresAt) <= now) { delete codes[code]; removed += 1; }
  }
  return removed;
}

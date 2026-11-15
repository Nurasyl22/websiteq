// ============================================================================
//  «Шешен сөз» Telegram боты — іскерлік логика.
//
//  Модуль транспортан тәуелсіз: `handleUpdate()` сұраныс денесін (Telegram
//  update) алып, жауаптарды Bot API клиенті арқылы жібереді. Сол себепті оны
//  вебхук арқылы да (server.js), long polling арқылы да (telegram-bot.js)
//  бірдей қолдануға болады, ал тесттер желісіз жұмыс істейді.
//
//  Құрылымы:
//    1) мәтін форматтары (күн сөзі, үлгерім, көмек) — таза функциялар;
//    2) дәреже есебі — сайттағы `frontend/scripts/progress.js` ережесімен бірдей;
//    3) XP есебі — `src/models/progress.js` ережелерін қайта пайдаланады;
//    4) командалар өңдеушісі және мини-квиз күйі.
//
//  ҚАУІПСІЗДІК: дұрыс жауаптар клиентке (Telegram-ға) ЕШҚАШАН жіберілмейді,
//  тексеру тек сервер ішінде жүреді. Токен логқа жазылмайды.
// ============================================================================

import { grantXp, touchStreak, applyWeeklyChallenge } from '../models/progress.js';
import { escapeHtml, chunkText } from './telegram-api.js';
import { createChatLinkCode, linkTelegramAccount, pruneChatLinkCodes, normalizeTelegramCode } from './telegram-link.js';

/** Сайт мекенжайы (батырмалар мен сілтемелер үшін). */
export const DEFAULT_SITE_URL = 'https://zhaik.xyz';
/** Мини-квиз: 5 сұрақ, әр дұрыс жауапқа 5 XP (күнделікті шек жалпы — 150 XP). */
export const BOT_QUIZ_QUESTION_COUNT = 5;
export const BOT_QUIZ_XP_PER_CORRECT = 5;
export const BOT_QUIZ_TTL_MS = 30 * 60 * 1000;
/** Байланыстыру кодының жарамдылық мерзімі (server.js-те де 15 минут). */
export const LINK_CODE_TTL_MS = 15 * 60 * 1000;
/** Бір чаттан минутына осынша әрекет қабылданады (спам мен AI шығынына қарсы). */
export const CHAT_RATE_LIMIT = 20;
export const CHAT_RATE_WINDOW_MS = 60 * 1000;

const RANKS = [
  { name: 'Шәкірт', icon: '🌱' },
  { name: 'Ізденуші', icon: '📘' },
  { name: 'Білгір', icon: '💡' },
  { name: 'Би', icon: '⚖️' },
  { name: 'Шешен', icon: '🏆' }
];

/** XP бойынша дәрежені есептейді (сайтпен бірдей ереже). */
export function rankForXp(xp) {
  const value = Math.max(0, Math.round(Number(xp) || 0));
  let level = 1;
  let min = 0;
  let nextRequired = 50;
  for (let next = 2; next < 1000; next++) {
    const required = next === 2 ? 50 : next === 3 ? 120 : 120 + (next - 3) * 100;
    if (value < min + required) { nextRequired = required; break; }
    min += required;
    level = next;
    nextRequired = next === 2 ? 120 : 120 + (next - 3) * 100;
  }
  const name = RANKS[Math.min(level - 1, RANKS.length - 1)];
  return {
    level,
    name: level > 5 ? `${name.name} · ${level}-деңгей` : name.name,
    icon: name.icon,
    min,
    nextMin: min + nextRequired,
    remaining: Math.max(0, min + nextRequired - value)
  };
}

/** Telegram-ға жарамды HTML-мәтінге айналдырады (барлық пайдаланушы мәтіні escape). */
export function formatDailyWord({ day, word, siteUrl = DEFAULT_SITE_URL }) {
  if (!word) return 'Бүгінгі сөз әзірге табылмады. Кейінірек қайталап көріңіз.';
  const parts = [
    `📖 <b>Күн сөзі</b> · ${escapeHtml(day)}`,
    '',
    `«${escapeHtml(word.text)}»`,
    '',
    `— <i>${escapeHtml(word.author || 'Халық даналығы')}</i>`
  ];
  if (word.context) parts.push(escapeHtml(word.context));
  if (word.source) parts.push(`<i>${escapeHtml(word.source)}</i>`);
  parts.push('', `<a href="${escapeHtml(siteUrl)}/jinak.html">Жинақтан көбірек оқу →</a>`);
  return parts.join('\n');
}

/** Үлгерім туралы қысқа есеп. */
export function formatProgress(progress, { siteUrl = DEFAULT_SITE_URL, linked = true } = {}) {
  const state = progress || {};
  const xp = Math.max(0, Number(state.xp) || 0);
  const rank = rankForXp(xp);
  const dailyXp = Math.max(0, Number(state.dailyXp) || 0);
  const streak = Math.max(0, Number(state.streak) || 0);
  const done = Array.isArray(state.completed) ? state.completed.length : 0;
  const best = Math.max(0, Number(state.best) || 0);
  const lines = [
    `${rank.icon} <b>${escapeHtml(rank.name)}</b> дәрежесі`,
    '',
    `⭐ Барлық XP: <b>${xp}</b>`,
    `📅 Бүгін жиналған: ${dailyXp} / 150 XP`,
    `🔥 Күн қатары: ${streak}`,
    `📚 Орындалған тапсырма: ${done}`,
    best ? `🎯 Үздік квиз: ${best}/10` : null,
    '',
    rank.remaining > 0
      ? `Келесі дәрежеге ${rank.remaining} XP қалды.`
      : 'Ең жоғары дәрежеге жеттіңіз — жалғастыра беріңіз!'
  ].filter(line => line !== null);
  if (!linked) {
    lines.push('', 'ℹ️ XP есептелуі үшін аккаунтты байланыстырыңыз: ботқа /link жіберіп, кодты сайттағы Telegram бетіне енгізіңіз.');
  }
  lines.push('', `<a href="${escapeHtml(siteUrl)}/progress.html">Толық үлгерім →</a>`);
  return lines.join('\n');
}

/** Көмек мәтіні. */
export function formatHelp({ siteUrl = DEFAULT_SITE_URL, linked = false } = {}) {
  const lines = [
    '🏛 <b>Шешен сөз — көмекші</b>',
    '',
    'Бұл бот қазақтың шешендік өнерін оқуға көмектеседі: күн сайын бір шешендік сөз, мини-квиз, дау кейстері және Шешен AI.',
    '',
    '<b>Командалар</b>',
    '/word — бүгінгі күн сөзі',
    '/quiz — мини-квиз (5 сұрақ, күніне бір рет)',
    '/case — би рөлінде: дау кейсі',
    '/person <i>аты</i> — тұлға туралы іздеу',
    '/progress — менің үлгерімім',
    '/ai <i>сұрағыңыз</i> — Шешен AI-ға сұрақ',
    '/settings — хабарлама баптаулары',
    '/link — байланыстыру кодын алу',
    '/unlink — байланысты өшіру',
    '/help — осы көмек',
    '',
    linked
      ? '✅ Аккаунтыңыз байланысқан: XP мен күн қатары сайтпен бірге есептеледі.'
      : 'ℹ️ Аккаунт байланыспаған. <code>/link</code> жіберіңіз — бот код береді, оны сайттағы Telegram бетіне енгізіңіз. Сонда XP есептеледі.',
    '',
    `<a href="${escapeHtml(siteUrl)}">zhaik.xyz</a> · оқу платформасы`
  ];
  return lines.join('\n');
}

/** Басты мәзір (inline батырмалар). */
export function mainMenuKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '📖 Күн сөзі', callback_data: 'word' }, { text: '🎯 Мини-квиз', callback_data: 'quiz' }],
      [{ text: '⚖️ Дау кейсі', callback_data: 'case' }, { text: '📊 Үлгерім', callback_data: 'progress' }],
      [{ text: '🤖 Шешен AI', callback_data: 'ai' }, { text: 'ℹ️ Көмек', callback_data: 'help' }]
    ]
  };
}

/** Команданы бөліп оқиды: `/ai Мәтін` → { command: 'ai', argument: 'Мәтін' }. */
export function parseCommand(text) {
  const raw = String(text || '').trim();
  if (!raw.startsWith('/')) return null;
  // /word@bot_name → /word
  const [head, ...rest] = raw.slice(1).split(/\s+/);
  const command = head.split('@')[0].toLowerCase();
  return { command, argument: rest.join(' ').trim() };
}

/**
 * Квиз нәтижесі бойынша XP береді — сайттағы ережемен бірдей
 * (`server.js` /api/auth/progress): күндік шек 150 XP, әр дұрыс жауап 5 XP,
 * streak Asia/Almaty күнімен жаңарады.
 * @returns {{xp:number, progress:object, alreadyDone:boolean, weeklyXp:number}}
 */
export function applyQuizReward(user, { today, score, questionCount = BOT_QUIZ_QUESTION_COUNT, title = 'Мини-квиз (Telegram)' }) {
  user.progress ||= {};
  const current = user.progress;
  current.done ||= {};
  current.completed ||= [];
  current.weeklyScores ||= {};
  const eventId = `quiz:${today}:bot`;
  if (current.done[eventId]) {
    return { xp: 0, progress: current, alreadyDone: true, weeklyXp: 0 };
  }
  const correct = Math.max(0, Math.min(questionCount, Number(score) || 0));
  // МАҢЫЗДЫ: grantXp() прогрестің НОРМАЛДАНҒАН көшірмесін қайтарады —
  // сондықтан нәтижені user.progress-ке қайта жазамыз.
  const granted = grantXp(current, correct * BOT_QUIZ_XP_PER_CORRECT, today);
  const progress = granted.progress;
  user.progress = progress;
  progress.done ||= current.done;
  progress.completed ||= current.completed;
  progress.weeklyScores ||= current.weeklyScores;
  // Streak: кеше белсенді болса +1, әйтпесе 1-ден басталады.
  touchStreak(progress, today);
  progress.runs = (Number(progress.runs) || 0) + 1;
  progress.best = Math.max(Number(progress.best) || 0, correct);
  progress.done[eventId] = today;
  progress.completed.unshift({
    id: eventId,
    kind: 'quiz',
    title: String(title).slice(0, 120),
    date: today,
    score: correct,
    xp: granted.earned,
    channel: 'telegram'
  });
  progress.completed = progress.completed.slice(0, 200);
  const weeklyXp = applyWeeklyChallenge(progress, today);
  return { xp: granted.earned, progress, alreadyDone: false, weeklyXp };
}

/** Сұрақтан клиентке жіберілетін қауіпсіз көрініс (дұрыс жауапсыз). */
export function publicQuizQuestion(question, index, total) {
  return {
    id: question.id,
    prompt: `🎯 <b>${index + 1}/${total}</b>\n\n${escapeHtml(question.prompt)}${question.context ? `\n\n<i>${escapeHtml(question.context)}</i>` : ''}`
  };
}

/** Квиз сұрағының батырмалары: qa:<id>:<нұсқа индексі>. */
export function quizKeyboard(question) {
  return {
    inline_keyboard: (question.options || []).map((option, index) => ([{
      text: String(option.label).slice(0, 60),
      callback_data: `qa:${question.id}:${index}`
    }]))
  };
}

/** Дау кейсінің мәтіні. */
export function formatDebateCase(item, siteUrl = DEFAULT_SITE_URL) {
  return [
    `⚖️ <b>Би рөлінде: ${escapeHtml(item.title)}</b>`,
    '',
    escapeHtml(item.context),
    '',
    `<b>${escapeHtml(item.sideA?.who || 'Бірінші тарап')}:</b> ${escapeHtml(item.sideA?.claim || '')}`,
    `<b>${escapeHtml(item.sideB?.who || 'Екінші тарап')}:</b> ${escapeHtml(item.sideB?.claim || '')}`,
    '',
    'Қалай шешер едіңіз?',
    '',
    `<a href="${escapeHtml(siteUrl)}/dau.html">Барлық кейстер →</a>`
  ].join('\n');
}

/** Бір тараптың тұлға іздеу нәтижесі. */
export function formatPerson(person, siteUrl = DEFAULT_SITE_URL) {
  if (!person) return 'Тұлға табылмады. Атын басқаша жазып көріңіз, мысалы: <code>/person Төле</code>';
  return [
    `🏛 <b>${escapeHtml(person.name)}</b>`,
    escapeHtml([person.years, person.region].filter(Boolean).join(' · ')),
    '',
    `<i>${escapeHtml(person.role || '')}</i>`,
    '',
    escapeHtml(person.blurb || ''),
    '',
    `<a href="${escapeHtml(siteUrl)}/tulgalar/${escapeHtml(person.slug)}/index.html">Толық профиль →</a>`
  ].join('\n');
}

/** Тұлғаны аты немесе slug бойынша іздеу (регистр мен қосымша жалғауға төзімді). */
export function findPerson(people, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return null;
  const list = Array.isArray(people) ? people : [];
  const exact = list.find(person =>
    String(person.slug || '').toLowerCase() === needle ||
    String(person.name || '').toLowerCase() === needle);
  if (exact) return exact;
  const starts = list.find(person => String(person.name || '').toLowerCase().startsWith(needle));
  if (starts) return starts;
  const includes = list.find(person => String(person.name || '').toLowerCase().includes(needle));
  return includes || null;
}

/** `HH:MM` түріндегі уақытты минутқа айналдырады; қате болса — null. */
export function parseClock(value) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Белгілі бір сағаттағы минуттық интервалға кіре ме (күнделікті жіберу). */
export function isMinuteOfDay(now, hour, minute) {
  return now.getHours() === hour && now.getMinutes() === minute;
}

/**
 * Хабарламаны бөліп жібереді (4096 таңба шегі).
 * @returns {Promise<{ok:boolean, sent:number, error?:string}>}
 */
export async function sendLongMessage(api, chatId, text, options = {}) {
  const chunks = chunkText(text, 3800);
  let sent = 0;
  for (let index = 0; index < chunks.length; index++) {
    const result = await api.sendMessage(chatId, chunks[index], {
      ...options,
      replyMarkup: index === chunks.length - 1 ? options.replyMarkup : undefined
    });
    if (!result.ok) return { ok: false, sent, error: result.description || result.error };
    sent += 1;
    if (index < chunks.length - 1) await new Promise(resolve => setTimeout(resolve, 350));
  }
  return { ok: true, sent };
}

/**
 * Тесттеуге ыңғайлы оқшау күй: әр экземпляр өз Map-тарын ұстайды.
 * (Серверде бір экземпляр — модуль деңгейінде жасалады.)
 */
export function createBotState() {
  return {
    sessions: new Map(),   // chatId → { kind:'quiz', ids:[], index, correct, expiresAt }
    buckets: new Map(),    // chatId → { count, until }
    aiCooldown: new Map()  // chatId → timestamp
  };
}

// ── Күнделікті жіберу (жоспарлаушы) ────────────────────────────────────────

/** Хабарлама жіберу уақыттары (күн сайын, жергілікті уақытпен). */
export const BOT_SCHEDULE = {
  dailyWord: { hour: 9, minute: 0 },
  reminder: { hour: 19, minute: 0 }
};

/** Күн сөзін барлық жазылған чатқа жібереді. */
export async function sendDailyWord(api, userDb, { day, word, siteUrl = DEFAULT_SITE_URL, save } = {}) {
  const links = userDb.telegramLinks || {};
  const text = formatDailyWord({ day, word, siteUrl });
  let sent = 0;
  let failed = 0;
  for (const [sub, link] of Object.entries(links)) {
    if (!link || link.dailyWord === false || !link.chatId) continue;
    const result = await api.sendMessage(link.chatId, text);
    if (result.ok) sent += 1;
    else {
      failed += 1;
      // 400/403 — пайдаланушы ботты бұғаттаған немесе чат жоқ: байланысты тазалаймыз.
      if ([400, 403].includes(Number(result.errorCode))) { delete links[sub]; if (save) await save(); }
    }
  }
  return { sent, failed };
}

/** Күн тапсырмасын еске салады (бүгін орындамағандарға). */
export async function sendDailyReminder(api, userDb, { day, save } = {}) {
  const links = userDb.telegramLinks || {};
  let sent = 0;
  let failed = 0;
  for (const [sub, link] of Object.entries(links)) {
    if (!link || link.reminders === false || !link.chatId) continue;
    const progress = userDb.users?.[sub]?.progress;
    const doneToday = Boolean(progress?.done?.[`daily:${day}`] || progress?.done?.[`quiz:${day}:bot`]);
    if (doneToday) continue;
    const result = await api.sendMessage(link.chatId, [
      '⏰ <b>Еске салу</b>',
      '',
      'Бүгінгі күн сөзін оқып, тапсырманы орындадыңыз ба?',
      'Күн тапсырмасы үшін +8 XP, мини-квиз үшін +25 XP.',
      '',
      '/word — күн сөзі · /quiz — мини-квиз'
    ].join('\n'), { replyMarkup: mainMenuKeyboard() });
    if (result.ok) sent += 1;
    else {
      failed += 1;
      if ([400, 403].includes(Number(result.errorCode))) { delete links[sub]; if (save) await save(); }
    }
  }
  return { sent, failed };
}

/**
 * `/link` командасының мәтіні: бот өзі код шығарады, қолданушы оны
 * сайтқа енгізеді (POP-UP ашпай-ақ, бір жақтан басталады).
 */
export function chatLinkText({ code, siteUrl = DEFAULT_SITE_URL, expiresInMinutes = 15 }) {
  const base = String(siteUrl).replace(/\/+$/, '');
  const href = `${escapeHtml(base)}/telegram.html?link=${escapeHtml(code)}`;
  return [
    '🔗 <b>Байланыстыру коды</b>',
    '',
    `<code>${escapeHtml(code)}</code>`,
    '',
    `Сайттағы <a href="${href}">Telegram бетін</a> ашыңыз — код автоматты түрде қойылады.`,
    `Немесе осы кодты сол беттегі өріске өз қолыңызбен енгізіңіз.`,
    '',
    `⏳ Код ${expiresInMinutes} минут ішінде жарамды және бір рет қолданылады.`
  ].join('\n');
}

/**
 * Ботты жасайды.
 *
 * @param {object} deps
 * @param {object} deps.api                Bot API клиенті (telegram-api.js)
 * @param {object} deps.store              { get(key), set(key, value) } — тұрақты күй
 * @param {object} deps.userDb             жадтағы қолданушы құжаты (server.js береді)
 * @param {Function} deps.saveUsers        қолданушы құжатын сақтау
 * @param {object} deps.content            { quotes, gameQuestions, gameAnswers, wordGames, debateCases, people }
 * @param {object} [deps.ai]               { ready(), ask(prompt), moderate(prompt), selfAnswer }
 * @param {Function} deps.today            Asia/Almaty бойынша бүгінгі күн (YYYY-MM-DD)
 * @param {string} [deps.siteUrl]
 * @param {object} [deps.log]
 * @param {Function} [deps.now]
 * @param {object} [deps.state]            createBotState() нәтижесі
 */
export function createTelegramBot(deps) {
  const {
    api,
    userDb,
    saveUsers = async () => {},
    content = {},
    ai = null,
    today,
    siteUrl = DEFAULT_SITE_URL,
    log = console,
    state = createBotState()
  } = deps;

  const quotes = Array.isArray(content.quotes) ? content.quotes : [];
  const gameQuestions = Array.isArray(content.gameQuestions) ? content.gameQuestions : [];
  const gameAnswers = content.gameAnswers && typeof content.gameAnswers === 'object' ? content.gameAnswers : {};
  const debateCases = Array.isArray(content.debateCases) ? content.debateCases : [];
  const people = Array.isArray(content.people) ? content.people : [];

  const links = () => (userDb.telegramLinks ||= {});
  const codes = () => (userDb.telegramCodes ||= {});

  /** chatId бойынша байланысқан аккаунтты табады. */
  const accountByChat = chatId => {
    const id = String(chatId);
    for (const [sub, link] of Object.entries(links())) {
      if (link && String(link.chatId) === id) return { sub, link, user: userDb.users?.[sub] || null };
    }
    return null;
  };

  /** Чатқа арналған rate limit. true — шек асқан. */
  const overLimit = chatId => {
    const id = String(chatId);
    const at = Date.now();
    const record = state.buckets.get(id);
    if (!record || record.until < at) { state.buckets.set(id, { count: 1, until: at + CHAT_RATE_WINDOW_MS }); return false; }
    record.count += 1;
    return record.count > CHAT_RATE_LIMIT;
  };

  /** Күн сөзін тәулікке тұрақты таңдайды (server.js-тегі dailyWord ережесімен бірдей). */
  const dailyWord = day => {
    if (!quotes.length) return null;
    const index = Math.floor(new Date(`${day}T00:00:00.000Z`).getTime() / 86400000) % quotes.length;
    return quotes[index];
  };

  const sendMenu = (chatId, text) => sendLongMessage(api, chatId, text, { replyMarkup: mainMenuKeyboard() });

  // ── Командалар ──────────────────────────────────────────────────────────

  const sendWord = async chatId => {
    await sendLongMessage(api, chatId, formatDailyWord({ day: today(), word: dailyWord(today()), siteUrl }));
  };

  const sendProgress = async chatId => {
    const found = accountByChat(chatId);
    if (!found) {
      await sendLongMessage(api, chatId, formatProgress(null, { siteUrl, linked: false }));
      return;
    }
    await sendLongMessage(api, chatId, formatProgress(found.user?.progress, { siteUrl, linked: true }));
  };

  const sendCase = async chatId => {
    if (!debateCases.length) {
      await api.sendMessage(chatId, 'Дау кейстері әзірге қосылмаған.');
      return;
    }
    const day = today();
    const index = Math.floor(new Date(`${day}T00:00:00.000Z`).getTime() / 86400000) % debateCases.length;
    const item = debateCases[index];
    const keyboard = {
      inline_keyboard: (item.options || []).map(option => ([{
        text: String(option.label).slice(0, 60),
        callback_data: `ca:${item.id}:${option.id}`
      }]))
    };
    await sendLongMessage(api, chatId, formatDebateCase(item, siteUrl), { replyMarkup: keyboard });
  };

  const sendPerson = async (chatId, query) => {
    if (!String(query || '').trim()) {
      await api.sendMessage(chatId, 'Іздеу үшін ат жазыңыз, мысалы: <code>/person Төле</code>');
      return;
    }
    await sendLongMessage(api, chatId, formatPerson(findPerson(people, query), siteUrl));
  };

  // ── Мини-квиз ───────────────────────────────────────────────────────────

  const sessionFor = chatId => {
    const session = state.sessions.get(String(chatId));
    if (!session) return null;
    if (session.expiresAt <= Date.now()) { state.sessions.delete(String(chatId)); return null; }
    return session;
  };

  const askQuizQuestion = async (chatId, session) => {
    const question = gameQuestions.find(item => item.id === session.ids[session.index]);
    if (!question) { await finishQuiz(chatId, session); return; }
    const total = session.ids.length;
    await sendLongMessage(api, chatId, publicQuizQuestion(question, session.index, total), {
      replyMarkup: quizKeyboard(question)
    });
  };

  const startQuiz = async chatId => {
    const found = accountByChat(chatId);
    if (found?.user?.progress?.done?.[`quiz:${today()}:bot`]) {
      await api.sendMessage(chatId, '🎯 Бүгінгі мини-квизді орындадыңыз. Ертең қайта келіңіз!\n\nСайттағы толық 10 сұрақты квиз де бар: ' + siteUrl + '/oyin.html');
      return;
    }
    if (gameQuestions.length < BOT_QUIZ_QUESTION_COUNT) {
      await api.sendMessage(chatId, 'Квиз сұрақтары әзірге жеткіліксіз.');
      return;
    }
    // Кездейсоқ 5 бұрын көрмеген сұрақ: Фишер–Йетс араластыруы.
    const pool = [...gameQuestions];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const session = {
      kind: 'quiz',
      ids: pool.slice(0, BOT_QUIZ_QUESTION_COUNT).map(item => item.id),
      index: 0,
      correct: 0,
      startedAt: Date.now(),
      expiresAt: Date.now() + BOT_QUIZ_TTL_MS
    };
    state.sessions.set(String(chatId), session);
    await api.sendMessage(chatId, `🎯 <b>Мини-квиз</b>\n\n${BOT_QUIZ_QUESTION_COUNT} сұрақ · 30 минут · әр дұрыс жауапқа ${BOT_QUIZ_XP_PER_CORRECT} XP`);
    await askQuizQuestion(chatId, session);
  };

  const answerQuiz = async (chatId, data, callbackId) => {
    const [, questionId, rawIndex] = String(data).split(':');
    const session = sessionFor(chatId);
    if (!session) {
      await api.answerCallbackQuery(callbackId, 'Квиз уақыты аяқталды. /quiz арқылы қайта бастаңыз.');
      return;
    }
    const expected = session.ids[session.index];
    if (questionId !== expected) {
      await api.answerCallbackQuery(callbackId, 'Бұл сұрақ ескірген.');
      return;
    }
    const question = gameQuestions.find(item => item.id === questionId);
    if (!question) { await api.answerCallbackQuery(callbackId, 'Сұрақ табылмады.'); return; }
    const optionIndex = Number(rawIndex);
    const option = question.options?.[optionIndex];
    if (!option) { await api.answerCallbackQuery(callbackId, 'Нұсқа табылмады.'); return; }
    const correctId = gameAnswers[questionId];
    const isCorrect = correctId === option.id;
    if (isCorrect) session.correct += 1;
    const correctOption = question.options.find(item => item.id === correctId);
    await api.answerCallbackQuery(callbackId, isCorrect ? 'Дұрыс! ✓' : 'Қате ✗');
    await sendLongMessage(api, chatId, [
      isCorrect ? '✅ <b>Дұрыс!</b>' : '❌ <b>Қате.</b>',
      '',
      isCorrect ? '' : `Дұрыс жауап: <b>${escapeHtml(correctOption?.label || '—')}</b>`,
      `Ұпай: ${session.correct}/${session.index + 1}`
    ].filter(Boolean).join('\n'));
    session.index += 1;
    if (session.index >= session.ids.length) await finishQuiz(chatId, session);
    else await askQuizQuestion(chatId, session);
  };

  const finishQuiz = async (chatId, session) => {
    state.sessions.delete(String(chatId));
    const total = session.ids.length;
    const score = session.correct;
    const percent = Math.round(score / total * 100);
    const found = accountByChat(chatId);
    let xpLine = '';
    if (found?.user) {
      const reward = applyQuizReward(found.user, { today: today(), score, questionCount: total });
      if (!reward.alreadyDone) await saveUsers();
      xpLine = reward.alreadyDone
        ? 'ℹ️ Бүгін бұл квиз есептелді — XP қайта қосылмайды.'
        : `⭐ +${reward.xp} XP${reward.weeklyXp ? ` · апталық тапсырма: +${reward.weeklyXp} XP` : ''}`;
      if (reward.progress) {
        const rank = rankForXp(reward.progress.xp);
        xpLine += `\n${rank.icon} Дәреже: <b>${escapeHtml(rank.name)}</b>`;
      }
    } else {
      xpLine = 'ℹ️ XP есептелуі үшін аккаунтты байланыстырыңыз: /link';
    }
    const verdict = percent >= 80 ? 'Керемет нәтиже! 👏' : percent >= 50 ? 'Жақсы, жалғастыра беріңіз.' : 'Материалды қайта қарап, ертең қайталап көріңіз.';
    await sendLongMessage(api, chatId, [
      '🎯 <b>Мини-квиз аяқталды</b>',
      '',
      `Нәтиже: <b>${score}/${total}</b> (${percent}%)`,
      xpLine,
      '',
      verdict,
      '',
      `<a href="${escapeHtml(siteUrl)}/oyin.html">Сайттағы толық квиз →</a>`
    ].join('\n'), { replyMarkup: mainMenuKeyboard() });
  };

  const answerCase = async (chatId, data, callbackId) => {
    const [, caseId, optionId] = String(data).split(':');
    const item = debateCases.find(entry => entry.id === caseId);
    if (!item) { await api.answerCallbackQuery(callbackId, 'Кейс табылмады.'); return; }
    const isCorrect = item.answer === optionId;
    await api.answerCallbackQuery(callbackId, isCorrect ? 'Дұрыс шешім!' : 'Басқаша шешуге болады.');
    const correctOption = (item.options || []).find(option => option.id === item.answer);
    await sendLongMessage(api, chatId, [
      isCorrect ? '✅ <b>Дұрыс шешім!</b>' : '⚖️ <b>Би былай шешер еді:</b>',
      '',
      correctOption ? `<b>${escapeHtml(correctOption.label)}</b>` : '',
      '',
      escapeHtml(item.explanation || ''),
      '',
      `<a href="${escapeHtml(siteUrl)}/dau.html">Басқа кейстер →</a>`
    ].filter(Boolean).join('\n'));
  };

  // ── Аккаунтты байланыстыру ──────────────────────────────────────────────

  const linkAccount = async (chatId, code, from) => {
    const normalized = normalizeTelegramCode(code);
    const entry = codes()[normalized];
    if (!entry) {
      await api.sendMessage(chatId, '❌ Код табылмады. Сайттағы <b>Telegram</b> бетінен қайта алыңыз: ' + siteUrl + '/telegram.html');
      return false;
    }
    if (Number(entry.expiresAt) <= Date.now()) {
      delete codes()[normalized];
      await saveUsers();
      await api.sendMessage(chatId, '⏰ Кодтың уақыты өтті. Сайтта жаңа код алыңыз: ' + siteUrl + '/telegram.html');
      return false;
    }
    const sub = String(entry.userId || '');
    const user = userDb.users?.[sub];
    if (!user) {
      delete codes()[normalized];
      await saveUsers();
      await api.sendMessage(chatId, '❌ Бұл кодқа сәйкес аккаунт табылмады. Сайттан жаңа код алыңыз.');
      return false;
    }
    // Бір чатқа бір ғана аккаунт — ереже ортақ модульде (telegram-link.js).
    linkTelegramAccount(userDb, { sub, chatId, username: from?.username, firstName: from?.first_name });
    delete codes()[normalized];
    await saveUsers();
    const displayName = user.profile?.name || from?.first_name || 'оқушы';
    await sendLongMessage(api, chatId, [
      `✅ <b>Байланыстырылды!</b>\n\nСәлем, ${escapeHtml(displayName)}!`,
      '',
      'Енді XP, күн қатары және жетістіктер осы аккаунтта есептеледі.',
      '',
      'Мәзірді ашу үшін /menu командасын жіберіңіз.'
    ].join('\n'), { replyMarkup: mainMenuKeyboard() });
    log.info?.('telegram.linked', { sub, chat: String(chatId) });
    return true;
  };

  /**
   * `/link` — бот өзі бір реттік код жасап, оны чатқа жібереді.
   * Қолданушы кірген сайттағы Telegram бетіне сол кодты енгізеді де,
   * байланыс бірден орнайды (сайттағы `POST /api/auth/telegram/claim`).
   */
  const sendChatLink = async (chatId, from) => {
    const found = accountByChat(chatId);
    if (found) {
      await sendLongMessage(api, chatId, [
        '🔗 <b>Аккаунт байланысқан</b>',
        '',
        `Бұл чат сайттағы <b>${escapeHtml(userDb.users?.[found.sub]?.profile?.name || 'оқушы')}</b> аккаунтына байланысқан.`,
        '',
        'Басқа аккаунтқа ауысу үшін алдымен /unlink жіберіңіз.'
      ].join('\n'));
      return { handled: true, kind: 'already_linked' };
    }
    userDb.telegramChatCodes ||= {};
    pruneChatLinkCodes(userDb);
    const entry = createChatLinkCode({ chatId, username: from?.username, firstName: from?.first_name });
    userDb.telegramChatCodes[entry.code] = entry;
    await saveUsers();
    await sendLongMessage(api, chatId, chatLinkText({ code: entry.code, siteUrl }), { replyMarkup: mainMenuKeyboard() });
    log.info?.('telegram.chat_code.created', { chat: String(chatId) });
    return { handled: true, kind: 'chat_code' };
  };

  const unlinkAccount = async chatId => {
    const found = accountByChat(chatId);
    if (!found) {
      await api.sendMessage(chatId, 'ℹ️ Бұл чат ешбір аккаунтқа байланыспаған.');
      return;
    }
    delete links()[found.sub];
    await saveUsers();
    await api.sendMessage(chatId, '🔓 Байланыс өшірілді. Хабарламалар тоқтатылды. Қайта байланыстыру үшін /link.');
    log.info?.('telegram.unlinked', { sub: found.sub });
  };

  const askToLink = async chatId => {
    await sendLongMessage(api, chatId, [
      '🔗 <b>Аккаунтты байланыстыру</b>',
      '',
      '<code>/link</code> командасын жіберіңіз — бот бір реттік код береді.',
      'Сосын сол кодты сайттағы Telegram бетіне енгізіңіз (немесе сілтемені басыңыз) — байланыс бірден орнайды.',
      '',
      `Сілтеме: ${escapeHtml(siteUrl)}/telegram.html`,
      '',
      'Кодсыз да күн сөзін, квизді және дау кейстерін қолдана аласыз — тек XP есептелмейді.'
    ].join('\n'));
  };

  // ── Баптаулар ───────────────────────────────────────────────────────────

  const sendSettings = async chatId => {
    const found = accountByChat(chatId);
    if (!found) { await askToLink(chatId); return; }
    const link = found.link;
    const label = (on, title) => `${on ? '✅' : '⛔'} ${title}`;
    await api.sendMessage(chatId, [
      '⚙️ <b>Хабарлама баптаулары</b>',
      '',
      label(link.dailyWord !== false, 'Күн сөзін жіберу (09:00)'),
      label(link.reminders !== false, 'Күн тапсырмасын еске салу (19:00)'),
      '',
      'Өзгерту үшін төмендегі түймені басыңыз.'
    ].join('\n'), {
      replyMarkup: {
        inline_keyboard: [
          [{ text: `${link.dailyWord !== false ? '⛔ Күн сөзін өшіру' : '✅ Күн сөзін қосу'}`, callback_data: 'pref:word' }],
          [{ text: `${link.reminders !== false ? '⛔ Еске салуды өшіру' : '✅ Еске салуды қосу'}`, callback_data: 'pref:reminders' }],
          [{ text: '🔓 Байланысты өшіру', callback_data: 'unlink' }]
        ]
      }
    });
  };

  const togglePref = async (chatId, which, callbackId) => {
    const found = accountByChat(chatId);
    if (!found) { await api.answerCallbackQuery(callbackId, 'Аккаунт байланыспаған.'); return; }
    const key = which === 'word' ? 'dailyWord' : 'reminders';
    found.link[key] = found.link[key] === false;
    await saveUsers();
    await api.answerCallbackQuery(callbackId, found.link[key] ? 'Қосылды' : 'Өшірілді');
    await sendSettings(chatId);
  };

  // ── Шешен AI ────────────────────────────────────────────────────────────

  const askAi = async (chatId, prompt) => {
    const question = String(prompt || '').trim();
    if (!question) {
      await sendLongMessage(api, chatId, '🤖 Сұрағыңызды осылай жазыңыз: <code>/ai Шешендік сөз деген не?</code>');
      return;
    }
    if (question.length > 1000) {
      await api.sendMessage(chatId, 'Сұрақ тым ұзын (1000 таңбаға дейін).');
      return;
    }
    if (!ai || !ai.ready?.()) {
      await api.sendMessage(chatId, '🤖 Шешен AI қазір қолжетімсіз. Сайттан көріңіз: ' + siteUrl + '/ai.html');
      return;
    }
    const last = state.aiCooldown.get(String(chatId)) || 0;
    if (Date.now() - last < 5000) {
      await api.sendMessage(chatId, '⏳ Сәл күтіңіз — алдыңғы жауап дайындалып жатыр.');
      return;
    }
    state.aiCooldown.set(String(chatId), Date.now());
    const verdict = ai.moderate?.(question);
    if (verdict?.blocked) {
      await sendLongMessage(api, chatId, ai.blockMessage || 'Бұл сұраққа жауап бере алмаймын.');
      return;
    }
    if (ai.isAboutSelf?.(question) && ai.selfAnswer) {
      await sendLongMessage(api, chatId, ai.selfAnswer);
      return;
    }
    // «Жазып жатыр» күйі — косметикалық, сәтсіз болса сұрақты тоқтатпайды.
    try { await api.sendChatAction(chatId, 'typing'); } catch { /* елемейміз */ }
    try {
      const answer = await ai.ask(question);
      await sendLongMessage(api, chatId, String(answer || 'Жауап алынбады.').slice(0, 6000));
    } catch (error) {
      log.warn?.('telegram.ai.failed', { message: String(error?.message || error).slice(0, 200) });
      await api.sendMessage(chatId, '🤖 AI жауап бере алмады. Сәл кейінірек қайталап көріңіз.');
    }
  };

  // ── Негізгі кіріс нүктесі ───────────────────────────────────────────────

  /** Бір Telegram update-ын өңдейді. */
  const handleUpdate = async update => {
    if (!update || typeof update !== 'object') return { handled: false };
    const message = update.message;
    const callback = update.callback_query;

    if (message) {
      const chat = message.chat || {};
      const chatId = chat.id;
      if (!chatId) return { handled: false };
      if (chat.type && chat.type !== 'private') {
        await api.sendMessage(chatId, 'Бот жеке чатта жұмыс істейді. Маған тікелей жазыңыз.');
        return { handled: true, kind: 'group_rejected' };
      }
      if (message.from?.is_bot) return { handled: false };
      if (overLimit(chatId)) {
        await api.sendMessage(chatId, 'Сұрау тым көп. Бір минуттан кейін қайталап көріңіз.');
        return { handled: true, kind: 'rate_limited' };
      }
      const text = String(message.text || '').trim();
      const command = parseCommand(text);

      if (command) {
        switch (command.command) {
          case 'start': {
            // /start <код> — терең сілтеме арқылы байланыстыру.
            if (command.argument) {
              const linked = await linkAccount(chatId, command.argument, message.from);
              return { handled: true, kind: linked ? 'linked' : 'link_failed' };
            }
            const found = accountByChat(chatId);
            await sendLongMessage(api, chatId, [
              '🏛 <b>Шешен сөз</b> — қазақтың шешендік өнері туралы оқу платформасының боты.',
              '',
              'Күн сайын бір шешендік сөз, мини-квиз, дау кейстері және Шешен AI.',
              found ? '✅ Аккаунтыңыз байланысқан.' : '🔗 XP есептелуі үшін аккаунтты байланыстырыңыз: /link',
              '',
              'Төмендегі мәзірді таңдаңыз немесе /help жазыңыз.'
            ].join('\n'), { replyMarkup: mainMenuKeyboard() });
            return { handled: true, kind: 'start' };
          }
          case 'menu':
            await sendMenu(chatId, 'Мәзір: нені ашайық?');
            return { handled: true, kind: 'menu' };
          case 'help':
            await sendLongMessage(api, chatId, formatHelp({ siteUrl, linked: Boolean(accountByChat(chatId)) }), { replyMarkup: mainMenuKeyboard() });
            return { handled: true, kind: 'help' };
          case 'word':
            await sendWord(chatId);
            return { handled: true, kind: 'word' };
          case 'quiz':
            await startQuiz(chatId);
            return { handled: true, kind: 'quiz' };
          case 'case':
            await sendCase(chatId);
            return { handled: true, kind: 'case' };
          case 'person':
            await sendPerson(chatId, command.argument);
            return { handled: true, kind: 'person' };
          case 'progress':
            await sendProgress(chatId);
            return { handled: true, kind: 'progress' };
          case 'settings':
            await sendSettings(chatId);
            return { handled: true, kind: 'settings' };
          case 'link':
            return await sendChatLink(chatId, message.from);
          case 'unlink':
            await unlinkAccount(chatId);
            return { handled: true, kind: 'unlink' };
          case 'ai':
            await askAi(chatId, command.argument);
            return { handled: true, kind: 'ai' };
          default:
            await sendLongMessage(api, chatId, 'Мұндай команда жоқ. /help — барлық командалар.');
            return { handled: true, kind: 'unknown_command' };
        }
      }

      // Мәтін команда емес: код па, сұрақ па?
      // Кодты әуелі тіркелімнен іздейміз (мерзімі өткен код туралы да
      // түсінікті жауап беру үшін), сосын пішініне қараймыз.
      const candidate = text.toUpperCase();
      if (candidate && (codes()[candidate] || /^[A-F0-9]{6,12}$/.test(candidate))) {
        const linked = await linkAccount(chatId, candidate, message.from);
        return { handled: true, kind: linked ? 'linked' : 'link_failed' };
      }
      if (text && accountByChat(chatId) === null) {
        // Байланыспаған қолданушыға да күн сөзін береміз — бот пайдалы болсын.
        await sendWord(chatId);
        return { handled: true, kind: 'word_fallback' };
      }
      // Байланысқан қолданушының кез келген мәтіні — AI сұрағы.
      await askAi(chatId, text);
      return { handled: true, kind: 'ai_freeform' };
    }

    if (callback) {
      const chatId = callback.message?.chat?.id;
      const data = String(callback.data || '');
      if (!chatId) {
        // Чат жоқ — тек callback-ты жабамыз (Telegram оны күтіп тұрады).
        try { await api.answerCallbackQuery(callback.id); } catch { /* елемейміз */ }
        return { handled: false };
      }
      if (overLimit(chatId)) {
        await api.answerCallbackQuery(callback.id, 'Тым жиі. Сәл күтіңіз.');
        return { handled: true, kind: 'rate_limited' };
      }
      if (data.startsWith('qa:')) { await answerQuiz(chatId, data, callback.id); return { handled: true, kind: 'quiz_answer' }; }
      if (data.startsWith('ca:')) { await answerCase(chatId, data, callback.id); return { handled: true, kind: 'case_answer' }; }
      if (data.startsWith('pref:')) { await togglePref(chatId, data.slice(5), callback.id); return { handled: true, kind: 'pref' }; }
      if (data === 'unlink') { await api.answerCallbackQuery(callback.id, 'Байланыс өшірілді.'); await unlinkAccount(chatId); return { handled: true, kind: 'unlink' }; }
      switch (data) {
        case 'word': await api.answerCallbackQuery(callback.id); await sendWord(chatId); return { handled: true, kind: 'word' };
        case 'quiz': await api.answerCallbackQuery(callback.id); await startQuiz(chatId); return { handled: true, kind: 'quiz' };
        case 'case': await api.answerCallbackQuery(callback.id); await sendCase(chatId); return { handled: true, kind: 'case' };
        case 'progress': await api.answerCallbackQuery(callback.id); await sendProgress(chatId); return { handled: true, kind: 'progress' };
        case 'ai':
          await api.answerCallbackQuery(callback.id);
          await sendLongMessage(api, chatId, '🤖 Шешен AI-дан сұрау үшін мәтінді осылай жіберіңіз:\n<code>/ai Дау кезінде қалай дәлел келтіру керек?</code>');
          return { handled: true, kind: 'ai_hint' };
        case 'help': {
          await api.answerCallbackQuery(callback.id);
          const found = accountByChat(chatId);
          await sendLongMessage(api, chatId, formatHelp({ siteUrl, linked: Boolean(found) }), { replyMarkup: mainMenuKeyboard() });
          return { handled: true, kind: 'help' };
        }
        default:
          await api.answerCallbackQuery(callback.id, 'Түсініксіз батырма.');
          return { handled: true, kind: 'unknown_callback' };
      }
    }

    return { handled: false };
  };

  return {
    handleUpdate,
    // Тесттер мен серверлік тапсырмалар үшін ішкі көмекшілер.
    accountByChat,
    dailyWord,
    startQuiz,
    state
  };
}

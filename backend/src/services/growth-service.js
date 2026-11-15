// ============================================================================
//  Фаза 8: өсу функциялары.
//
//  - Ашық оқу API (rate limit-пен): /api/public/people, /api/public/quotes
//  - Шақыру жүйесі: екі жаққа XP, теріс пайдалануға қарсы шектеу
//  - Кері байланыс
//  - Telegram байланысы (токен тек env-де)
// ============================================================================

import { randomBytes } from 'node:crypto';

/** Ашық API үшін қауіпсіз тұлға пішімі. */
export function publicPerson(person) {
  return {
    slug: person.slug,
    name: person.name,
    years: person.years,
    region: person.region,
    role: person.role,
    blurb: person.blurb,
    url: `/tulgalar/${person.slug}/index.html`
  };
}

/** Ашық API үшін қауіпсіз сөз пішімі. */
export function publicQuote(quote) {
  return {
    id: quote.id || null,
    text: quote.text,
    author: quote.author,
    context: quote.context || '',
    source: quote.source || 'Шешен сөз жинағы'
  };
}

/**
 * Ашық API пагинациясы.
 * @returns {{items:Array, total:number, page:number, pageSize:number}}
 */
export function paginate(items, { page = 1, pageSize = 20, maxPageSize = 100 } = {}) {
  const safePageSize = Math.max(1, Math.min(maxPageSize, Number(pageSize) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const start = (safePage - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    total: items.length,
    page: safePage,
    pageSize: safePageSize,
    totalPages: Math.max(1, Math.ceil(items.length / safePageSize))
  };
}

// ── Шақыру жүйесі ────────────────────────────────────────────────────────

export const REFERRAL_XP = 50;
export const REFERRAL_DAILY_CAP = 5;        // бір күнде ең көп 5 шақыру
export const REFERRAL_TOTAL_CAP = 50;       // жалпы шектеу

/**
 * Шақыруды тексеріп, XP береді.
 * Теріс пайдалануға қарсы: күндік шек, жалпы шек, өзін шақыруға болмайды.
 * @returns {{ok:boolean, reason?:string, xp?:number, referrer?:object}}
 */
export function applyReferral(userDb, { referrerCode, newUserSub, today }) {
  const referrer = Object.values(userDb.users || {}).find(account =>
    account.refCode && String(account.refCode).toUpperCase() === String(referrerCode || '').toUpperCase()
  );
  if (!referrer) return { ok: false, reason: 'not_found' };
  if (referrer.sub === newUserSub) return { ok: false, reason: 'self' };
  // Жаңа қолданушы бұрын шақырылған ба?
  const account = userDb.users[newUserSub];
  if (account?.referredBy) return { ok: false, reason: 'already' };

  referrer.referralLog ||= [];
  const sameDay = referrer.referralLog.filter(item => item.date === today).length;
  if (sameDay >= REFERRAL_DAILY_CAP) return { ok: false, reason: 'daily_cap' };
  if (referrer.referralLog.length >= REFERRAL_TOTAL_CAP) return { ok: false, reason: 'total_cap' };

  referrer.referralLog.push({ date: today, sub: newUserSub });
  referrer.progress ||= { xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] };
  referrer.progress.xp = (Number(referrer.progress.xp) || 0) + REFERRAL_XP;
  referrer.progress.referrals = (Number(referrer.progress.referrals) || 0) + 1;
  if (account) account.referredBy = referrer.sub;
  return { ok: true, xp: REFERRAL_XP, referrer };
}

// ── Telegram байланысы ───────────────────────────────────────────────────

/** Бір реттік байланыстыру кодын жасайды. */
export function createTelegramCode(userId, now = Date.now()) {
  return {
    code: randomBytes(4).toString('hex').toUpperCase(),
    userId,
    createdAt: now,
    expiresAt: now + 15 * 60 * 1000   // 15 минут
  };
}

/** Telegram хабарламасын жіберу (тек токен болса). */
export async function sendTelegramMessage(token, chatId, text) {
  if (!token || !chatId) return { ok: false, reason: 'not_configured' };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok && data.ok === true, data };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

/** Күн сөзін таңдайды (күнге тұрақты). */
export function dailyWord(quotes, day) {
  if (!Array.isArray(quotes) || !quotes.length) return null;
  const index = Math.floor(new Date(`${day}T00:00:00.000Z`).getTime() / 86400000) % quotes.length;
  return quotes[index];
}

/** Кері байланыс жазбасын құрады. */
export function createFeedback({ userId, kind, message, email, page, now = new Date() }) {
  return {
    id: randomBytes(8).toString('hex'),
    userId: userId || null,
    kind: ['general', 'bug', 'content', 'idea'].includes(kind) ? kind : 'general',
    message: String(message).slice(0, 2000),
    email: email ? String(email).slice(0, 254) : null,
    page: page ? String(page).slice(0, 120) : null,
    createdAt: now.toISOString()
  };
}

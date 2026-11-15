// ============================================================================
//  Фаза 6.4: AI жауап кэші.
//
//  Тек ЖАЛПЫ сұрақтар кэштеледі (жеке дерек немесе оқушы туралы сұрақ емес).
//  TTL — 6 сағат. Кэш жадта, шектеулі өлшемде (LRU-тәрізді).
// ============================================================================

const MAX_ENTRIES = 300;
const TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map();

/** Сұрақты кэш кілтіне айналдырады (нормализация). */
export function cacheKey(prompt, task, effort) {
  const normalized = String(prompt || '').toLowerCase().replace(/\s+/g, ' ').replace(/[?!.,;:]+$/g, '').trim();
  return `${task || 'chat'}|${effort || 'medium'}|${normalized}`;
}

/**
 * Сұрақ кэштеуге жарамды ма?
 * Жеке дерек (аты, email, жеке жағдай) болса — кэштелмейді.
 */
export function cacheable(prompt, history = []) {
  if (Array.isArray(history) && history.length > 0) return false;
  const text = String(prompt || '');
  if (text.length < 8 || text.length > 400) return false;
  // Жеке дерек белгілері: email, телефон.
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) return false;
  if (/\+?\d[\d\s()-]{7,}/.test(text)) return false;
  // Бірінші жақ (иелік/өзі туралы): «менің», «маған», «my», «мне».
  // Нақты тіркестерді іздейміз — «мен» жалғауы сөз ішінде кездесетіндіктен
  // жалаң «мен» сөзін пайдаланбаймыз (мыс. «мәтін», «меншік»).
  if (/(^|\s)(менің|мені|маған|өзім|өзімнің)(\s|$)/i.test(text)) return false;
  if (/(^|\s)(мой|моя|моё|меня|мне|себя)(\s|$)/i.test(text)) return false;
  if (/(^|\s)(my|me|mine|myself|i'm|im)(\s|$)/i.test(text)) return false;
  // Жеке есім (өзін таныстыру) үлгісі: «атым ...», «name is ...».
  if (/(атым|есімім|name\s+is)/i.test(text)) return false;
  return true;
}

/** Кэштен оқиды (мерзімі өткенді өшіреді). */
export function get(prompt, task, effort, now = Date.now()) {
  const key = cacheKey(prompt, task, effort);
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < now) { cache.delete(key); return null; }
  // LRU: соңына жылжытамыз.
  cache.delete(key);
  cache.set(key, entry);
  return entry.answer;
}

/** Кэшке жазады. */
export function set(prompt, task, effort, answer, now = Date.now()) {
  if (!answer) return;
  const key = cacheKey(prompt, task, effort);
  cache.set(key, { answer, createdAt: now, expiresAt: now + TTL_MS });
  // Шектен асса — ең ескілерін өшіреміз.
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

/** Тазалау (тесттер үшін). */
export function clearCache() { cache.clear(); }
export function cacheSize() { return cache.size; }
export function sweepCache(now = Date.now()) {
  let removed = 0;
  for (const [key, entry] of cache) {
    if (entry.expiresAt < now) { cache.delete(key); removed += 1; }
  }
  return removed;
}
export { TTL_MS, MAX_ENTRIES };

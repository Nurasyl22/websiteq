// Fixed-window rate limiter. Жадтағы Map — бір инстанс үшін жеткілікті.
// Көлденең масштабтау қажет болса, Redis-ке көшіру керек (әзірге емес).

const buckets = new Map();

/**
 * @returns {boolean} true — шек асып кетті (сұрауды қабылдамау керек)
 */
export function limited(bucket, key, max, windowMs) {
  const id = `${bucket}:${key}`;
  const now = Date.now();
  const record = buckets.get(id);
  if (!record || record.until < now) {
    buckets.set(id, { count: 1, until: now + windowMs });
    return false;
  }
  record.count += 1;
  return record.count > max;
}

/** Мерзімі өткен жазбаларды тазалайды. */
export function sweepLimiter(now = Date.now()) {
  let removed = 0;
  for (const [key, value] of buckets) {
    if (value.until < now) { buckets.delete(key); removed += 1; }
  }
  return removed;
}

/** Тек тесттер үшін: барлық шектеулерді тазалау. */
export function resetLimiter() { buckets.clear(); }

/** Тек тесттер/диагностика үшін: ағымдағы жазба саны. */
export function limiterSize() { return buckets.size; }

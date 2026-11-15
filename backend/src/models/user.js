// Домендік пішімдер: қолданушы, профиль, бос прогресс.
// Таза функциялар — I/O жоқ, сондықтан тесттеуге оңай.

/** Бос прогресс құрылымы (жаңа оқушы). */
export function blankProgress() {
  return {
    xp: 0, runs: 0, best: 0, streak: 0,
    lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
    done: {}, weeklyScores: {}, completed: []
  };
}

/** Прогресс объектісін қауіпсіз толықтырады. */
export function normalizeProgress(progress) {
  const base = blankProgress();
  if (!progress || typeof progress !== 'object') return base;
  return {
    ...base,
    ...progress,
    xp: Math.max(0, Number(progress.xp) || 0),
    runs: Math.max(0, Number(progress.runs) || 0),
    best: Math.max(0, Number(progress.best) || 0),
    streak: Math.max(0, Number(progress.streak) || 0),
    dailyXp: Math.max(0, Number(progress.dailyXp) || 0),
    done: progress.done && typeof progress.done === 'object' ? progress.done : {},
    weeklyScores: progress.weeklyScores && typeof progress.weeklyScores === 'object' ? progress.weeklyScores : {},
    completed: Array.isArray(progress.completed) ? progress.completed : []
  };
}

/** Жаңа қолданушы жазбасы. */
export function createUser({ sub, email, profile, passwordHash, refCode = null, referredBy = null }) {
  return {
    sub,
    email,
    profile: profile || null,
    passwordHash: passwordHash || null,
    createdAt: new Date().toISOString(),
    role: 'student',
    sessionVersion: 0,
    refCode,
    referredBy,
    prefs: {},
    chats: [],
    progress: blankProgress()
  };
}

/** Қазақстан уақытымен бүгінгі күн (YYYY-MM-DD). */
export function todayInKazakhstan(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);
}

/** Апта басы (дүйсенбі) — YYYY-MM-DD. */
export function weekStart(day) {
  const date = new Date(`${day}T00:00:00.000Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

/** Күнді N күнге жылжытады. */
export function addDays(day, amount) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

/** Апта нөмірі: '2026-W46'. */
export function isoWeek(now = new Date()) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNumber = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNumber + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const diff = date - firstThursday;
  const week = 1 + Math.round(diff / (7 * 24 * 3600 * 1000));
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Пайдалы қолданушы көрінісі (cookie/JSON-ға кетпейді). */
export function publicUser(user) {
  return {
    email: user.email,
    profile: user.profile || null,
    role: user.role || 'student',
    refCode: user.refCode || null,
    hasPassword: Boolean(user.passwordHash)
  };
}

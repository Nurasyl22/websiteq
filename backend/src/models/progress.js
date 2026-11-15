// Прогресс ережелері: XP, streak, күнделікті лимит.
// Бұл ережелер бұрын server.js ішінде шашырап жатқан; енді бір жерде.
import { DAILY_XP_CAP, XP_PER_CORRECT, DAILY_TASK_XP, WEEKLY_CHALLENGE_XP, COMPLETED_RETENTION_DAYS, MAX_COMPLETED } from '../config/constants.js';
import { addDays, weekStart, normalizeProgress } from './user.js';

/**
 * Күндік XP лимитін ескеріп, қанша XP қосуға болатынын есептейді.
 * @returns {{earned:number, progress:object}}
 */
export function grantXp(progress, desired, today) {
  const state = normalizeProgress(progress);
  if (state.dailyXpDate !== today) {
    state.dailyXpDate = today;
    state.dailyXp = 0;
  }
  const earned = Math.max(0, Math.min(Math.round(desired), DAILY_XP_CAP - state.dailyXp));
  state.xp += earned;
  state.dailyXp += earned;
  return { earned, progress: state };
}

/** Streak-ты жаңартады (кеше белсенді болса +1, әйтпесе 1). */
export function touchStreak(progress, today) {
  const state = progress;
  if (state.lastActiveDate === today) return state;
  const yesterday = addDays(today, -1);
  state.streak = state.lastActiveDate === yesterday ? (Number(state.streak) || 0) + 1 : 1;
  state.lastActiveDate = today;
  return state;
}

/** Тапсырма түріне қарай XP мөлшері. */
export function rewardFor(kind, score) {
  if (kind === 'daily') return DAILY_TASK_XP;
  return Math.max(0, Number(score) || 0) * XP_PER_CORRECT;
}

/**
 * Апталық тапсырманы тексереді: квиз + екі шағын ойын 80%+.
 * @returns {number} қосылған XP (0 немесе 100)
 */
export function applyWeeklyChallenge(progress, today) {
  const week = weekStart(today);
  const key = `weekly:${week}`;
  const state = progress;
  state.done ||= {};
  state.completed ||= [];
  if (state.done[key]) return 0;
  const kinds = new Set(
    state.completed
      .filter(item => typeof item.date === 'string' && item.date >= week && Number(item.score) >= 8)
      .map(item => item.kind)
  );
  if (!(kinds.has('quiz') && kinds.has('author') && kinds.has('continuation'))) return 0;
  state.done[key] = today;
  state.xp = (Number(state.xp) || 0) + WEEKLY_CHALLENGE_XP;
  state.completed.unshift({
    id: key, kind: 'weekly', title: 'Апталық тапсырма: 3 ойын 80%+',
    date: today, score: 3, xp: WEEKLY_CHALLENGE_XP
  });
  state.completed = state.completed.slice(0, MAX_COMPLETED);
  return WEEKLY_CHALLENGE_XP;
}

/** Ескі жазбаларды тазалайды (90 күн). */
export function pruneOldEntries(progress, today) {
  const state = progress;
  const keepSince = addDays(today, -COMPLETED_RETENTION_DAYS);
  for (const [id, date] of Object.entries(state.done || {})) {
    if (!id.startsWith('task_') && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < keepSince) delete state.done[id];
  }
  const activeWeek = weekStart(today);
  for (const [weekId, week] of Object.entries(state.weeklyScores || {})) {
    if (weekId < activeWeek && (!week.ready || state.done[`weekly:${weekId}`])) delete state.weeklyScores[weekId];
  }
  return state;
}

/** Күнделікті XP көрсеткішін ағымдағы күнге келтіреді. */
export function ensureDailyXp(progress, today) {
  const state = progress;
  if (state.dailyXpDate !== today) {
    state.dailyXpDate = today;
    state.dailyXp = 0;
  }
  state.dailyXp = Number(state.dailyXp) || 0;
  return state;
}

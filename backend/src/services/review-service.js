// Spaced repetition: қате жауап берілген сұрақтар 1, 3, 7, 14 күннен кейін
// қайта шығады. 4-ші сәтті жауаптан кейін қатардан шығады.
import { REVIEW_INTERVALS, REVIEW_MAX_STEP } from '../config/constants.js';

/**
 * Келесі қайталау уақытын есептейді.
 * @param {number} step ағымдағы қадам (0..4)
 * @param {boolean} correct дұрыс жауап берді ме
 * @returns {{step:number, dueAt:Date, graduated:boolean}}
 */
export function nextReview(step, correct, now = new Date()) {
  const current = Math.max(0, Math.min(REVIEW_MAX_STEP, Number(step) || 0));
  if (correct) {
    const nextStep = current + 1;
    if (nextStep >= REVIEW_MAX_STEP) {
      return { step: REVIEW_MAX_STEP, dueAt: null, graduated: true };
    }
    const days = REVIEW_INTERVALS[nextStep] ?? REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1];
    return { step: nextStep, dueAt: new Date(now.getTime() + days * 86400000), graduated: false };
  }
  // Қате: бірінші сатыға қайтарып, ертеңге белгілейміз.
  return {
    step: 0,
    dueAt: new Date(now.getTime() + REVIEW_INTERVALS[0] * 86400000),
    graduated: false
  };
}

/** Жаңа жазба үшін бастапқы күй (ертең қайталанады). */
export function initialReview(now = new Date()) {
  return { step: 0, dueAt: new Date(now.getTime() + REVIEW_INTERVALS[0] * 86400000) };
}

/** Қайталауға тиісті (due_at <= now) жазбаларды сүзеді. */
export function dueItems(items, now = new Date()) {
  return (Array.isArray(items) ? items : [])
    .filter(item => item && item.intervalStep < REVIEW_MAX_STEP && item.dueAt && new Date(item.dueAt) <= now)
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
}

/** Келесі қайталау күнін адамға түсінікті етіп қайтарады. */
export function describeDue(dueAt) {
  if (!dueAt) return 'Аяқталды';
  const date = new Date(dueAt);
  // Айырманы тәулікке дөңгелектейміз: 1 күн 1 сағат → «Ертең», 1.6 күн → «2 күннен кейін».
  const days = Math.round((date.getTime() - Date.now()) / 86400000);
  if (days <= 0) return 'Бүгін';
  if (days === 1) return 'Ертең';
  return `${days} күннен кейін`;
}

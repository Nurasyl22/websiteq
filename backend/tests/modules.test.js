// Тест: жаңа модульдер (config, middleware, models, services) дұрыс жұмыс істейді.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { blankProgress, normalizeProgress, todayInKazakhstan, weekStart, addDays, isoWeek } from '../src/models/user.js';
import { grantXp, touchStreak, rewardFor, applyWeeklyChallenge, pruneOldEntries } from '../src/models/progress.js';
import { nextReview, initialReview, dueItems, describeDue } from '../src/services/review-service.js';
import { limited, resetLimiter, sweepLimiter } from '../src/middleware/rate-limit.js';
import { CSP, sameOrigin, securityHeaders } from '../src/middleware/security.js';
import { createSessionTools } from '../src/middleware/session.js';
import { DAILY_XP_CAP, REVIEW_INTERVALS } from '../src/config/constants.js';
import { validateEnv } from '../src/config/env.js';

describe('Прогресс ережелері', () => {
  test('бос прогресс дұрыс құрылымда', () => {
    const progress = blankProgress();
    assert.equal(progress.xp, 0);
    assert.deepEqual(progress.done, {});
    assert.deepEqual(progress.completed, []);
  });

  test('normalizeProgress бүлінген деректерді түзейді', () => {
    const normalized = normalizeProgress({ xp: -50, runs: 'abc', done: null, completed: 'жоқ' });
    assert.equal(normalized.xp, 0);
    assert.equal(normalized.runs, 0);
    assert.deepEqual(normalized.done, {});
    assert.deepEqual(normalized.completed, []);
  });

  test('XP күнделікті шекпен қосылады', () => {
    const progress = blankProgress();
    const today = '2026-01-15';
    const first = grantXp(progress, 100, today);
    assert.equal(first.earned, 100);
    assert.equal(first.progress.xp, 100);
    const second = grantXp(first.progress, 100, today);
    assert.equal(second.earned, 50, `қалған лимит 50 болуы керек (${DAILY_XP_CAP})`);
    assert.equal(second.progress.xp, 150);
    const third = grantXp(second.progress, 100, today);
    assert.equal(third.earned, 0);
  });

  test('XP келесі күні қайта ашылады', () => {
    const progress = blankProgress();
    const first = grantXp(progress, 150, '2026-01-15');
    const next = grantXp(first.progress, 100, '2026-01-16');
    assert.equal(next.earned, 100);
    assert.equal(next.progress.dailyXp, 100);
  });

  test('streak дәйекті күндерде өседі', () => {
    const progress = blankProgress();
    touchStreak(progress, '2026-01-15');
    assert.equal(progress.streak, 1);
    touchStreak(progress, '2026-01-16');
    assert.equal(progress.streak, 2);
    touchStreak(progress, '2026-01-18');
    assert.equal(progress.streak, 1, 'үзілістен кейін 1-ге қайтады');
  });

  test('rewardFor ережелері', () => {
    assert.equal(rewardFor('daily', 1), 8);
    assert.equal(rewardFor('quiz', 10), 50);
    assert.equal(rewardFor('quiz', 0), 0);
  });

  test('апталық тапсырма 3 ойын 80%+ болса 100 XP', () => {
    const progress = blankProgress();
    const today = '2026-01-15';
    progress.completed = [
      { kind: 'quiz', date: '2026-01-15', score: 9 },
      { kind: 'author', date: '2026-01-15', score: 8 },
      { kind: 'continuation', date: '2026-01-15', score: 10 }
    ];
    const xp = applyWeeklyChallenge(progress, today);
    assert.equal(xp, 100);
    assert.equal(progress.xp, 100);
    // Екінші рет берілмейді.
    assert.equal(applyWeeklyChallenge(progress, today), 0);
  });

  test('90 күннен ескі жазбалар тазаланады', () => {
    const progress = blankProgress();
    progress.done = { 'daily:2020-01-01': '2020-01-01', 'task_keep': '2020-01-01' };
    pruneOldEntries(progress, '2026-01-15');
    assert.equal(progress.done['daily:2020-01-01'], undefined);
    assert.equal(progress.done['task_keep'], '2020-01-01', 'task_ жазбалары сақталады');
  });
});

describe('Күн және апта көмекшілері', () => {
  test('todayInKazakhstan YYYY-MM-DD қайтарады', () => {
    assert.match(todayInKazakhstan(new Date('2026-01-15T10:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  });

  test('weekStart дүйсенбіні қайтарады', () => {
    assert.equal(weekStart('2026-01-15'), '2026-01-12'); // бейсенбі → дүйсенбі
    assert.equal(weekStart('2026-01-12'), '2026-01-12'); // дүйсенбі
    assert.equal(weekStart('2026-01-18'), '2026-01-12'); // жексенбі
  });

  test('addDays дұрыс жылжытады', () => {
    assert.equal(addDays('2026-01-31', 1), '2026-02-01');
    assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  });

  test('isoWeek нөмірі', () => {
    assert.match(isoWeek(new Date('2026-11-15T00:00:00Z')), /^\d{4}-W\d{2}$/);
  });
});

describe('Spaced repetition', () => {
  test('жаңа жазба ертеңге белгіленеді', () => {
    const now = new Date('2026-01-15T00:00:00Z');
    const review = initialReview(now);
    assert.equal(review.step, 0);
    const diffDays = Math.round((review.dueAt - now) / 86400000);
    assert.equal(diffDays, REVIEW_INTERVALS[0]);
  });

  test('дұрыс жауап қадамды арттырады: 1→3→7→14', () => {
    const now = new Date('2026-01-15T00:00:00Z');
    let review = { step: 0 };
    const gaps = [];
    for (let i = 0; i < 3; i++) {
      review = nextReview(review.step, true, now);
      gaps.push(Math.round((review.dueAt - now) / 86400000));
    }
    assert.deepEqual(gaps, [3, 7, 14]);
  });

  test('4-ші дұрыс жауаптан кейін аяқталады', () => {
    const now = new Date('2026-01-15T00:00:00Z');
    const review = nextReview(3, true, now);
    assert.equal(review.graduated, true);
    assert.equal(review.dueAt, null);
  });

  test('қате жауап бірінші сатыға қайтарады', () => {
    const now = new Date('2026-01-15T00:00:00Z');
    const review = nextReview(2, false, now);
    assert.equal(review.step, 0);
    assert.equal(Math.round((review.dueAt - now) / 86400000), 1);
  });

  test('dueItems мерзімі жеткендерді сүзеді', () => {
    const now = new Date('2026-01-15T00:00:00Z');
    const items = [
      { questionId: 'a', intervalStep: 0, dueAt: '2026-01-14T00:00:00Z' },
      { questionId: 'b', intervalStep: 0, dueAt: '2026-01-20T00:00:00Z' },
      { questionId: 'c', intervalStep: 4, dueAt: '2026-01-01T00:00:00Z' }
    ];
    const due = dueItems(items, now);
    assert.deepEqual(due.map(item => item.questionId), ['a']);
  });

  test('describeDue мәтіні', () => {
    assert.equal(describeDue(null), 'Аяқталды');
    assert.equal(describeDue(new Date(Date.now() - 1000)), 'Бүгін');
    assert.equal(describeDue(new Date(Date.now() + 86400000 + 60000)), 'Ертең');
  });
});

describe('Rate limit', () => {
  test('шек асқанда true қайтарады', () => {
    resetLimiter();
    for (let i = 0; i < 3; i++) assert.equal(limited('test', 'k', 3, 60000), false);
    assert.equal(limited('test', 'k', 3, 60000), true);
  });

  test('әр түрлі кілттер бөлек саналады', () => {
    resetLimiter();
    assert.equal(limited('test', 'a', 1, 60000), false);
    assert.equal(limited('test', 'b', 1, 60000), false);
    assert.equal(limited('test', 'a', 1, 60000), true);
  });

  test('sweepLimiter мерзімі өткенді тазалайды', () => {
    resetLimiter();
    limited('x', 'y', 5, 10);
    assert.equal(sweepLimiter(Date.now() + 100), 1);
  });
});

describe('Орта айнымалыларын тексеру', () => {
  const full = {
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=require',
    COOKIE_SECRET: 'a'.repeat(40),
    GOOGLE_CLIENT_ID: '123-abc.apps.googleusercontent.com',
    PUBLIC_ORIGIN: 'https://zhaik.xyz'
  };

  test('бәрі дұрыс болса ok', () => {
    const report = validateEnv(full, { production: true });
    assert.equal(report.ok, true);
    assert.deepEqual(report.missing, []);
    assert.deepEqual(report.invalid, []);
  });

  test('өндірісте жетіспейтін атауларды санамалайды', () => {
    const report = validateEnv({}, { production: true });
    assert.equal(report.ok, false);
    assert.deepEqual(report.missing.sort(), ['COOKIE_SECRET', 'DATABASE_URL', 'GOOGLE_CLIENT_ID', 'PUBLIC_ORIGIN']);
  });

  test('әзірлеуде жетіспеушілік — тек ескерту', () => {
    const report = validateEnv({}, { production: false });
    assert.equal(report.ok, true);
    assert.ok(report.warnings.length > 0);
  });

  test('қысқа COOKIE_SECRET өндірісте қате', () => {
    const report = validateEnv({ ...full, COOKIE_SECRET: 'short' }, { production: true });
    assert.equal(report.ok, false);
    assert.ok(report.invalid.some(item => item.key === 'COOKIE_SECRET'));
  });

  test('postgres емес DATABASE_URL қате', () => {
    const report = validateEnv({ ...full, DATABASE_URL: 'mysql://bad' }, { production: true });
    assert.equal(report.ok, false);
    assert.ok(report.invalid.some(item => item.key === 'DATABASE_URL'));
  });

  test('хабарламада құпия мәндер жоқ', () => {
    const report = validateEnv({ ...full, COOKIE_SECRET: 'short' }, { production: true });
    const text = JSON.stringify(report);
    assert.equal(text.includes(full.DATABASE_URL), false);
    assert.equal(text.includes('short'), false);
  });

  test('өндірісте localhost PUBLIC_ORIGIN қате', () => {
    const report = validateEnv({ ...full, PUBLIC_ORIGIN: 'http://localhost:3000' }, { production: true });
    assert.equal(report.ok, false);
    assert.ok(report.invalid.some(item => item.key === 'PUBLIC_ORIGIN'));
  });

  test('әзірлеуде localhost PUBLIC_ORIGIN қабылданады', () => {
    const report = validateEnv({ ...full, PUBLIC_ORIGIN: 'http://localhost:3000' }, { production: false });
    assert.equal(report.ok, true);
  });

  test('COOKIE_SECURE=false тек ескерту', () => {
    const report = validateEnv({ ...full, COOKIE_SECURE: 'false' }, { production: true });
    assert.equal(report.ok, true);
    assert.ok(report.warnings.some(item => item.includes('COOKIE_SECURE')));
  });

  test('AI_BASE_URL + AI_MODEL дұрыс болса ескерту жоқ', () => {
    const report = validateEnv({ ...full, AI_BASE_URL: 'https://api.deploy.com/api/v1', AI_MODEL: 'my-model' }, { production: true });
    assert.equal(report.ok, true);
    assert.equal(report.warnings.some(item => item.includes('AI')), false);
  });

  test('AI_BASE_URL ғана болса AI_MODEL ескертуі шығады', () => {
    const report = validateEnv({ ...full, AI_BASE_URL: 'https://api.deploy.com/api/v1' }, { production: true });
    assert.equal(report.ok, true);
    assert.ok(report.warnings.includes('AI_MODEL'));
  });

  test('AI_MODEL ғана болса AI_BASE_URL ескертуі шығады', () => {
    const report = validateEnv({ ...full, AI_MODEL: 'my-model' }, { production: true });
    assert.equal(report.ok, true);
    assert.ok(report.warnings.includes('AI_BASE_URL'));
  });

  test('AI_BASE_URL схемасыз болса қате', () => {
    const report = validateEnv({ ...full, AI_BASE_URL: 'api.deploy.com/api/v1', AI_MODEL: 'm' }, { production: true });
    assert.equal(report.ok, false);
    assert.ok(report.invalid.some(item => item.key === 'AI_BASE_URL'));
  });

  test('кастомный провайдер жоқ болса ескерту, ескі провайдер кілттері еленбейді', () => {
    const report = validateEnv({ ...full, DEEPSEEK_API_KEY: 'ignored', OPENROUTER_API_KEY: 'ignored' }, { production: true });
    assert.ok(report.warnings.some(item => item.includes('AI провайдері жоқ')));
  });

  test('AI кілттері хабарламаға түспейді', () => {
    const secret = 'sk-very-secret-value-1234567890';
    const report = validateEnv({ ...full, AI_BASE_URL: 'https://api.deploy.com/v1', AI_MODEL: 'm', AI_API_KEY: secret }, { production: true });
    assert.equal(JSON.stringify(report).includes(secret), false);
  });
});

describe('Қауіпсіздік middleware', () => {
  test('CSP-те script-src unsafe-inline жоқ', () => {
    const scriptSrc = CSP.split(';').find(part => part.trim().startsWith('script-src'));
    assert.equal(scriptSrc.includes("'unsafe-inline'"), false);
  });

  test('CSP YouTube-қа рұқсат береді', () => {
    assert.ok(CSP.includes('youtube-nocookie.com'));
  });

  test('securityHeaders микрофонға рұқсат береді (дауыс практикасы)', () => {
    const headers = securityHeaders({ cookieSecure: true });
    assert.match(headers['Permissions-Policy'], /microphone=\(self\)/);
    assert.match(headers['Permissions-Policy'], /camera=\(\)/);
    assert.ok(headers['Strict-Transport-Security']);
  });

  test('sameOrigin өз доменін қабылдайды', () => {
    assert.equal(sameOrigin({ headers: { origin: 'https://zhaik.xyz', host: 'zhaik.xyz' } }, 'https://zhaik.xyz'), true);
  });

  test('sameOrigin бөгде доменді қабылдамайды', () => {
    assert.equal(sameOrigin({ headers: { origin: 'https://evil.example', host: 'zhaik.xyz' } }, 'https://zhaik.xyz'), false);
  });

  test('sameOrigin Origin болмаса рұқсат береді (curl)', () => {
    assert.equal(sameOrigin({ headers: {}, host: 'zhaik.xyz' }), true);
  });
});

describe('Сессия', () => {
  const config = { cookieSecret: 'x'.repeat(40), sessionMs: 1000 * 60, cookieName: 'test_session', cookieSecure: false };
  const tools = createSessionTools(config);
  const users = { 'u1': { sub: 'u1', email: 'a@example.com', sessionVersion: 0 } };
  const findUser = sub => users[sub] || null;

  test('сессия қолтаңбасын тексеру', () => {
    const token = tools.sessionFor(users.u1);
    const req = { headers: { cookie: `test_session=${token}` } };
    const session = tools.getSession(req, findUser);
    assert.equal(session?.sub, 'u1');
  });

  test('бүлінген қолтаңба қабылданбайды', () => {
    const token = tools.sessionFor(users.u1);
    const req = { headers: { cookie: `test_session=${token.split('.')[0]}.forged` } };
    assert.equal(tools.getSession(req, findUser), null);
  });

  test('sessionVersion өзгерсе сессия жарамсыз', () => {
    const token = tools.sessionFor(users.u1);
    users.u1.sessionVersion = 1;
    const req = { headers: { cookie: `test_session=${token}` } };
    assert.equal(tools.getSession(req, findUser), null);
    users.u1.sessionVersion = 0;
  });

  test('қысқа COOKIE_SECRET сессияны өшіреді', () => {
    const weak = createSessionTools({ ...config, cookieSecret: 'short' });
    const token = weak.sessionFor(users.u1);
    assert.equal(weak.getSession({ headers: { cookie: `test_session=${token}` } }, findUser), null);
  });

  test('cookie HttpOnly және SameSite', () => {
    const cookie = tools.cookieOptions('abc', 100);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.equal(cookie.includes('Secure'), false, 'HTTP режимінде Secure болмауы керек');
  });
});

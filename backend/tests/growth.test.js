// Фаза 8: ашық API, шақыру, кері байланыс және Telegram тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { paginate, applyReferral, createTelegramCode, dailyWord, createFeedback, publicPerson, REFERRAL_XP } from '../src/services/growth-service.js';

const blankProgress = () => ({
  xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
  done: {}, weeklyScores: {}, completed: []
});

describe('Фаза 8: growth-service (бірлік)', () => {
  test('paginate шектеулерді сақтайды', () => {
    const items = Array.from({ length: 55 }, (_, index) => index);
    const result = paginate(items, { page: 2, pageSize: 20 });
    assert.equal(result.items.length, 20);
    assert.equal(result.total, 55);
    assert.equal(result.page, 2);
    assert.equal(result.totalPages, 3);
    assert.equal(result.items[0], 20);
  });

  test('paginate шамадан тыс pageSize-ты шектейді', () => {
    const result = paginate([1, 2, 3], { pageSize: 9999 });
    assert.ok(result.pageSize <= 100, `pageSize: ${result.pageSize}`);
  });

  test('publicPerson жеке деректі қайтармайды', () => {
    const person = publicPerson({ slug: 'tole-bi', name: 'Төле би', years: '1663', region: 'Ұлы жүз', role: 'Би', blurb: 'Тест', email: 'secret@example.com' });
    assert.equal(person.email, undefined);
    assert.equal(person.url, '/tulgalar/tole-bi/index.html');
  });

  test('шақыру XP береді және күндік шектеуді ұстанады', () => {
    const db = {
      users: {
        ref: { sub: 'ref', email: 'ref@example.com', refCode: 'ABC123', progress: blankProgress() },
        u1: { sub: 'u1', email: 'u1@example.com', progress: blankProgress() }
      }
    };
    const first = applyReferral(db, { referrerCode: 'ABC123', newUserSub: 'u1', today: '2026-01-15' });
    assert.equal(first.ok, true);
    assert.equal(db.users.ref.progress.xp, REFERRAL_XP);
    assert.equal(db.users.u1.referredBy, 'ref');
  });

  test('өзін шақыруға болмайды', () => {
    const db = {
      users: { ref: { sub: 'ref', refCode: 'ABC123', progress: blankProgress() } }
    };
    assert.equal(applyReferral(db, { referrerCode: 'ABC123', newUserSub: 'ref', today: '2026-01-15' }).ok, false);
  });

  test('қайта шақыру еленбейді', () => {
    const db = {
      users: {
        ref: { sub: 'ref', refCode: 'ABC123', progress: blankProgress() },
        u1: { sub: 'u1', referredBy: 'ref', progress: blankProgress() }
      }
    };
    const result = applyReferral(db, { referrerCode: 'ABC123', newUserSub: 'u1', today: '2026-01-15' });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'already');
  });

  test('күндік шектеу 5', () => {
    const db = {
      users: {
        ref: { sub: 'ref', refCode: 'ABC123', progress: blankProgress(), referralLog: [] }
      }
    };
    for (let i = 0; i < 5; i++) {
      db.users[`u${i}`] = { sub: `u${i}`, progress: blankProgress() };
      assert.equal(applyReferral(db, { referrerCode: 'ABC123', newUserSub: `u${i}`, today: '2026-01-15' }).ok, true);
    }
    db.users.u9 = { sub: 'u9', progress: blankProgress() };
    const blocked = applyReferral(db, { referrerCode: 'ABC123', newUserSub: 'u9', today: '2026-01-15' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'daily_cap');
  });

  test('белгісіз код табылмайды', () => {
    const db = { users: { a: { sub: 'a', refCode: 'AAA111', progress: blankProgress() } } };
    assert.equal(applyReferral(db, { referrerCode: 'ZZZ999', newUserSub: 'b', today: '2026-01-15' }).ok, false);
  });

  test('Telegram коды 15 минутқа жарамды', () => {
    const now = Date.now();
    const code = createTelegramCode('user-1', now);
    assert.match(code.code, /^[A-F0-9]{8}$/);
    assert.equal(code.userId, 'user-1');
    assert.equal(code.expiresAt - now, 15 * 60 * 1000);
  });

  test('dailyWord күнге тұрақты', () => {
    const quotes = [{ id: 'q1', text: 'А', author: 'X' }, { id: 'q2', text: 'Б', author: 'Y' }, { id: 'q3', text: 'В', author: 'Z' }];
    const first = dailyWord(quotes, '2026-01-15');
    const second = dailyWord(quotes, '2026-01-15');
    assert.equal(first.id, second.id, 'сол күнде бірдей болуы керек');
    assert.ok(first.id);
  });

  test('createFeedback дұрыс пішім', () => {
    const entry = createFeedback({ userId: 'u1', kind: 'bug', message: 'Қате бар', email: 'a@example.com', page: '/oyin.html' });
    assert.match(entry.id, /^[a-f0-9]{16}$/);
    assert.equal(entry.kind, 'bug');
    assert.equal(entry.message, 'Қате бар');
  });

  test('createFeedback жарамсыз kind-ты general етеді', () => {
    const entry = createFeedback({ message: 'Тест хабарлама', kind: 'қате' });
    assert.equal(entry.kind, 'general');
  });
});

describe('Фаза 8: API тесттері', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('growth-pass-123');
    server = await startServer({
      users: {
        'g1': {
          sub: 'g1', email: 'g1@example.com', passwordHash, role: 'student',
          profile: { name: 'Оқушы Бір', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress(), refCode: 'INVITE1'
        },
        'admin-1': {
          sub: 'admin-1', email: 'admin@example.com', passwordHash, role: 'admin',
          profile: { name: 'Әкімші', gender: 'unspecified', birthDate: '1990-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async email => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email, password: 'growth-pass-123' } });
    return client;
  };

  test('ашық API: /api/public/people кірусіз қолжетімді', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/public/people?pageSize=5');
    assert.equal(status, 200);
    assert.equal(data.items.length, 5);
    assert.equal(data.total, 50);
    assert.ok(data.license);
    // Жеке дерек болмауы керек.
    for (const person of data.items) {
      assert.equal(person.email, undefined);
      assert.ok(person.slug && person.name);
    }
  });

  test('ашық API: іздеу жұмыс істейді', async () => {
    const client = makeClient(server.base);
    const { data } = await client.request('/api/public/people?q=Төле');
    assert.ok(data.items.length >= 1);
    assert.ok(data.items.some(person => person.name.includes('Төле')));
  });

  test('ашық API: quotes қолжетімді', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/public/quotes?pageSize=5');
    assert.equal(status, 200);
    assert.equal(data.items.length, 5);
    assert.ok(data.total >= 40, `дәйексөз саны: ${data.total}`);
  });

  test('ашық API: күн сөзі', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/public/daily');
    assert.equal(status, 200);
    assert.match(data.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(data.word);
    assert.ok(data.word.text);
  });

  test('ашық API: rate limit белсенді', async () => {
    const client = makeClient(server.base);
    let blocked = false;
    for (let i = 0; i < 70; i++) {
      const { status } = await client.request('/api/public/people?pageSize=1');
      if (status === 429) { blocked = true; break; }
    }
    assert.equal(blocked, true, '60 сұраудан кейін 429 болуы керек');
  });

  test('кері байланыс жіберу', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/feedback', {
      method: 'POST', body: { kind: 'bug', message: 'Бетте қате бар, тексеріңіз.', page: '/oyin.html' }
    });
    assert.equal(status, 201);
    assert.ok(data.id);
  });

  test('қысқа кері байланыс 400', async () => {
    const client = await login('g1@example.com');
    const { status } = await client.request('/api/feedback', { method: 'POST', body: { message: 'қысқа' } });
    assert.equal(status, 400);
  });

  test('әкімші кері байланысты көреді, email көрінбейді', async () => {
    const admin = await login('admin@example.com');
    const { status, data } = await client_get(admin, '/api/admin/feedback');
    assert.equal(status, 200);
    assert.ok(data.feedback.length >= 1);
    for (const item of data.feedback) {
      assert.equal(item.email, undefined, 'email көрінбеуі керек');
      assert.equal(typeof item.hasEmail, 'boolean');
    }
  });

  test('оқушы кері байланыс тізімін көре алмайды', async () => {
    const client = await login('g1@example.com');
    const { status } = await client.request('/api/admin/feedback');
    assert.equal(status, 403);
  });

  test('шақыру статистикасы', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/referrals');
    assert.equal(status, 200);
    assert.equal(data.refCode, 'INVITE1');
    assert.ok(data.inviteLink.includes('INVITE1'));
    assert.equal(data.xpPerInvite, REFERRAL_XP);
  });

  test('Telegram бапталмаған болса 503', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/telegram/link', { method: 'POST' });
    assert.equal(status, 503);
    assert.equal(data.configured, false);
  });

  test('Telegram күйі: байланыспаған', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/telegram');
    assert.equal(status, 200);
    assert.equal(data.configured, false);
    assert.equal(data.linked, false);
  });

  test('sitemap жаңартылған (жария беттер)', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/sitemap.xml', { raw: true });
    // sitemap статикалық файл ретінде қолжетімді.
    assert.ok([200, 302].includes(response.status));
  });
});

// Көмекші: GET сұрау (локальды wrapper).
async function client_get(client, path) {
  return client.request(path);
}

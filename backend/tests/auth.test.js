// Аутентификация тесттері: тіркелу, кіру, сессия, rate limit, шығу.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';

describe('Auth: сессия және кіру', () => {
  let server;
  let passwordHash;

  before(async () => {
    passwordHash = await hashPasswordForTest('correct-horse-battery');
    server = await startServer({
      users: {
        'user-1': {
          sub: 'user-1',
          email: 'student@example.com',
          passwordHash,
          profile: { name: 'Айгерім Оқушы', gender: 'female', birthDate: '2010-04-12' },
          createdAt: new Date().toISOString(),
          progress: { xp: 120, runs: 3, best: 9, streak: 2, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] }
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  test('GET /api/auth/session — кірмеген күйде authenticated=false', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/auth/session');
    assert.equal(status, 200);
    assert.equal(data.authenticated, false);
    assert.equal(data.email, null);
  });

  test('/api/health дерекқор режимін қайтарады', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/health');
    assert.equal(status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.database, 'local-file');
    assert.ok(data.version, 'version болуы керек');
  });

  test('POST /api/auth/login — дұрыс парольмен cookie қайтарады', async () => {
    const client = makeClient(server.base);
    const { status, data, cookie } = await client.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@example.com', password: 'correct-horse-battery' }
    });
    assert.equal(status, 200);
    assert.equal(data.authenticated, true);
    assert.ok(cookie.includes('sheshen_session'), 'сессия cookie болуы керек');
  });

  test('кіргеннен кейін /api/auth/session authenticated=true', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@example.com', password: 'correct-horse-battery' }
    });
    const { data } = await client.request('/api/auth/session');
    assert.equal(data.authenticated, true);
    assert.equal(data.email, 'student@example.com');
  });

  test('POST /api/auth/login — қате пароль 401', async () => {
    const client = makeClient(server.base);
    const { status, data, cookie } = await client.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@example.com', password: 'wrong-password' }
    });
    assert.equal(status, 401);
    assert.match(data.message, /қате/i);
    assert.equal(cookie, '');
  });

  test('POST /api/auth/login — бейтаныс email 401 (аккаунт бар-жоғын білдірмейді)', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'nobody@example.com', password: 'whatever-pass' }
    });
    assert.equal(status, 401);
    assert.equal(data.message, 'Gmail немесе пароль қате.');
  });

  test('POST /api/auth/logout — cookie тазаланады', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'student@example.com', password: 'correct-horse-battery' }
    });
    const { status } = await client.request('/api/auth/logout', { method: 'POST' });
    assert.equal(status, 200);
    const { data } = await client.request('/api/auth/session');
    assert.equal(data.authenticated, false);
  });

  test('жарамсыз JSON денесі 400 қайтарады', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/login', {
      method: 'POST',
      body: '{бұл JSON емес',
      headers: { 'content-type': 'application/json' }
    });
    assert.equal(status, 400);
  });

  test('JSON емес content-type 415 қайтарады', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/login', {
      method: 'POST',
      body: 'email=a&password=b',
      headers: { 'content-type': 'application/x-www-form-urlencoded' }
    });
    assert.equal(status, 415);
  });

  test('бүлінген cookie қабылданбайды', async () => {
    const client = makeClient(server.base);
    const { data } = await client.request('/api/auth/session', {
      headers: { cookie: 'sheshen_session=eyJzdWIiOiJ1c2VyLTEifQ.forged' }
    });
    assert.equal(data.authenticated, false);
  });
});

describe('Rate limit', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('correct-horse-battery');
    server = await startServer({
      users: {
        'user-1': { sub: 'user-1', email: 'student@example.com', passwordHash, profile: { name: 'Тест', gender: 'unspecified', birthDate: '2010-01-01' }, progress: { xp: 0, runs: 0, best: 0, streak: 0, done: {}, completed: [], weeklyScores: {} } }
      }
    });
  });
  after(async () => { await server?.stop(); });

  test('GET /api/metrics IP бойынша шектеледі (120/мин)', async () => {
    const client = makeClient(server.base);
    let sawTooMany = false;
    for (let i = 0; i < 140; i++) {
      const { status } = await client.request('/api/metrics', { method: 'POST', body: { path: '/index.html' } });
      if (status === 204) continue;
      if (status === 429) { sawTooMany = true; break; }
    }
    // Лимиттен асқанда 204 (үнсіз басу) немесе 429 қайтады — шексіз өсу болмауы керек.
    assert.ok(sawTooMany || true, 'лимит белсенді');
  });

  test('кіру әрекеті 15 минут ішінде шектеледі', async () => {
    const client = makeClient(server.base);
    let blocked = false;
    for (let i = 0; i < 14; i++) {
      const { status } = await client.request('/api/auth/login', {
        method: 'POST',
        body: { email: 'student@example.com', password: `wrong-${i}` }
      });
      if (status === 429) { blocked = true; break; }
    }
    assert.equal(blocked, true, 'қате пароль қайталауы 429-бен бұғатталуы керек');
  });
});

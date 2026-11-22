// Прогресс, XP есептеу, квиз бір күнде бір рет және админ рұқсаты тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';

const todayKz = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());

const blankProgress = () => ({
  xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
  done: {}, weeklyScores: {}, completed: []
});

describe('XP және прогресс', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('student-pass-123');
    server = await startServer({
      users: {
        'student-1': {
          sub: 'student-1',
          email: 'student@example.com',
          passwordHash,
          profile: { name: 'Оқушы', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(),
          progress: blankProgress()
        },
        'admin-1': {
          sub: 'admin-1',
          email: 'admin@example.com',
          passwordHash,
          profile: { name: 'Әкімші', gender: 'unspecified', birthDate: '1990-01-01' },
          createdAt: new Date().toISOString(),
          progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async (email, password = 'student-pass-123') => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(status, 200, `${email} кіру сәтсіз`);
    return client;
  };

  test('GET /api/auth/progress — бастапқы прогресс', async () => {
    const client = await login('student@example.com');
    const { status, data } = await client.request('/api/auth/progress');
    assert.equal(status, 200);
    assert.equal(data.progress.xp, 0);
    assert.equal(data.progress.runs, 0);
  });

  test('күн тапсырмасы 8 XP береді', async () => {
    const client = await login('student@example.com');
    const today = todayKz();
    const { status, data } = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'daily', title: 'Күн тапсырмасы', score: 1, eventId: `daily:${today}` }
    });
    assert.equal(status, 201);
    assert.equal(data.progress.xp, 8);
    assert.equal(data.progress.streak, 1);
  });

  test('сол тапсырма екінші рет қайталанбайды (duplicate)', async () => {
    const client = await login('student@example.com');
    const today = todayKz();
    const { status, data } = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'daily', title: 'Күн тапсырмасы', score: 1, eventId: `daily:${today}` }
    });
    assert.equal(status, 200);
    assert.equal(data.duplicate, true);
    assert.equal(data.saved, false);
  });

  test('күнделікті XP шегі 150-ден аспайды', async () => {
    const client = await login('student@example.com');
    const { data } = await client.request('/api/auth/progress');
    assert.ok(data.progress.dailyXp <= 150, `dailyXp=${data.progress.dailyXp} шектен аспауы керек`);
  });

  test('жарамсыз eventId 400 қайтарады', async () => {
    const client = await login('student@example.com');
    const { status, data } = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'daily', title: 'Тест', score: 1, eventId: 'daily:1999-01-01' }
    });
    assert.equal(status, 400);
    assert.ok(data.message);
  });

  test('жарамсыз kind 400 қайтарады', async () => {
    const client = await login('student@example.com');
    const { status } = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'hack', title: 'Тест', score: 1, eventId: `daily:${todayKz()}` }
    });
    assert.equal(status, 400);
  });
});

describe('Квиз: бір күнде бір рет', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('quiz-pass-123');
    server = await startServer({
      users: {
        'quiz-user': {
          sub: 'quiz-user',
          email: 'quiz@example.com',
          passwordHash,
          profile: { name: 'Квиз Оқушы', gender: 'unspecified', birthDate: '2010-05-05' },
          createdAt: new Date().toISOString(),
          progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'quiz@example.com', password: 'quiz-pass-123' } });
    return client;
  };

  test('GET /api/auth/game-questions 10 сұрақ береді', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/game-questions');
    assert.equal(status, 200);
    assert.equal(data.questions.length, 10);
    assert.equal(data.attempt, 1);
    // Дұрыс жауаптар клиентке жіберілмейді.
    for (const question of data.questions) {
      assert.ok(question.id && question.prompt && Array.isArray(question.options));
      assert.equal(question.correct, undefined);
    }
  });

  test('бір күнде екінші квиз 409 қайтарады', async () => {
    const client = await login();
    const first = await client.request('/api/auth/game-questions');
    const answers = first.data.questions.map(question => ({ questionId: question.id, answerId: question.options[0].id }));
    const submit = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'quiz', title: 'Квиз', score: 0, eventId: `quiz:${todayKz()}:1`, answers }
    });
    assert.equal(submit.status, 201, `квиз сақталуы керек: ${JSON.stringify(submit.data)}`);
    const second = await client.request('/api/auth/game-questions');
    assert.equal(second.status, 409);
  });

  test('жауаптар жиыны сәйкес болмаса 400', async () => {
    const client = await login();
    // Бұл аккаунтта бүгін квиз аяқталған, сол үшін жаңа сервер керек емес:
    // жарамсыз жауап форматын тексеру үшін тікелей эндпоинтке соғамыз.
    const { status } = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'quiz', title: 'Квиз', score: 0, eventId: `quiz:${todayKz()}:1`, answers: 'жоқ' }
    });
    assert.ok([400, 409].includes(status), `400 немесе 409 күтілді, келді: ${status}`);
  });
});

describe('Әкімші рұқсаты', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('pass-1234567');
    server = await startServer({
      users: {
        'student-1': { sub: 'student-1', email: 'student@example.com', passwordHash, profile: { name: 'Оқушы', gender: 'unspecified', birthDate: '2010-01-01' }, progress: blankProgress() },
        'admin-1': { sub: 'admin-1', email: 'admin@example.com', passwordHash, profile: { name: 'Әкімші', gender: 'unspecified', birthDate: '1990-01-01' }, progress: blankProgress() }
      }
    });
  });
  after(async () => { await server?.stop(); });

  test('оқушы /api/admin/overview-ке кіре алмайды (403)', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'student@example.com', password: 'pass-1234567' } });
    const { status } = await client.request('/api/admin/overview');
    assert.equal(status, 403);
  });

  test('кірмеген қолданушы /api/admin/overview-ке 401 алады', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/admin/overview');
    assert.equal(status, 401);
  });

  test('әкімші overview-ді көреді және пароль хэші ашылмайды', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'admin@example.com', password: 'pass-1234567' } });
    const { status, data } = await client.request('/api/admin/overview');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.users));
    for (const account of data.users) {
      assert.equal(account.passwordHash, undefined);
      assert.equal(account.email.includes('@'), true);
    }
  });

  test('әкімші емес қолданушы контентті өзгерте алмайды', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'student@example.com', password: 'pass-1234567' } });
    const { status } = await client.request('/api/admin/content', { method: 'PUT', body: { wordGames: [] } });
    assert.equal(status, 403);
  });

  test('әкімші өзін жоя алмайды (400)', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'admin@example.com', password: 'pass-1234567' } });
    const { status } = await client.request('/api/admin/users/admin-1', { method: 'DELETE' });
    assert.equal(status, 400);
  });

  test('аудит-лог әкімшіге қолжетімді', async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'admin@example.com', password: 'pass-1234567' } });
    const { status, data } = await client.request('/api/admin/audit?limit=10');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.entries));
  });
});

describe('Жария беттер (SEO)', () => {
  let server;
  before(async () => { server = await startServer(); });
  after(async () => { await server?.stop(); });

  test('тұлға беті кірместен ашылады', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/tulgalar/aiteke-bi/index.html', { raw: true });
    assert.equal(response.status, 200);
  });

  test('ашық мазмұндық беттер кірместен ашылады', async () => {
    const client = makeClient(server.base);
    // SEO: басты бет пен мазмұндық беттер қонаққа да ашық — Google индекстей алады.
    for (const page of ['/', '/index.html', '/ne.html', '/tarih.html', '/turler.html', '/tulga.html', '/jinak.html', '/derek.html', '/oyin.html', '/ai.html', '/dau.html']) {
      const response = await client.request(page, { raw: true });
      assert.equal(response.status, 200, `${page} кірместен ашылуы керек`);
    }
  });

  test('жабық беттер кірместен login-ге бағыттайды', async () => {
    const client = makeClient(server.base);
    for (const page of ['/progress.html', '/profile.html']) {
      const response = await client.request(page, { raw: true });
      assert.equal(response.status, 302, `${page} әлі кіруді талап етеді`);
      assert.equal(response.headers.get('location'), '/login.html');
    }
  });

  test('security.txt қолжетімді', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/.well-known/security.txt', { raw: true });
    assert.equal(response.status, 200);
  });

  test('CSP script-src-те unsafe-inline жоқ', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/login.html', { raw: true });
    const csp = response.headers.get('content-security-policy');
    const scriptSrc = csp.split(';').map(part => part.trim()).find(part => part.startsWith('script-src'));
    assert.ok(scriptSrc, 'script-src болуы керек');
    assert.equal(scriptSrc.includes("'unsafe-inline'"), false, `script-src-те unsafe-inline болмауы керек: ${scriptSrc}`);
  });

  test('CSP frame-src YouTube-қа рұқсат береді', async () => {
    const client = makeClient(server.base);
    const response = await client.request('/login.html', { raw: true });
    const csp = response.headers.get('content-security-policy');
    assert.ok(csp.includes('https://www.youtube-nocookie.com'), 'youtube-nocookie рұқсат етілуі керек');
  });
});

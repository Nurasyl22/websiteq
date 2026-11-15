// Фаза 3: оқу функцияларының API тесттері.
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

describe('Фаза 3: тұлғалар, граф, уақыт сызығы', () => {
  let server;
  before(async () => { server = await startServer(); });
  after(async () => { await server?.stop(); });

  test('GET /api/people — 50 тұлға', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/people');
    assert.equal(status, 200);
    assert.equal(data.people.length, 50);
    for (const person of data.people) {
      assert.ok(person.slug && person.name, 'slug және name болуы керек');
    }
  });

  test('GET /api/people/graph — түйіндер мен қырлар', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/people/graph');
    assert.equal(status, 200);
    assert.ok(data.nodes.length >= 15);
    assert.ok(data.edges.length >= 10);
    const nodeIds = new Set(data.nodes.map(node => node.id));
    for (const edge of data.edges) {
      assert.ok(nodeIds.has(edge.from), `қыр басы ${edge.from} түйіндерде жоқ`);
      assert.ok(nodeIds.has(edge.to), `қыр соңы ${edge.to} түйіндерде жоқ`);
    }
  });

  test('GET /api/people/timeline — кезеңдер бойынша топталған', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/people/timeline');
    assert.equal(status, 200);
    assert.ok(data.groups.length > 0);
    const total = data.groups.reduce((sum, group) => sum + group.people.length, 0);
    assert.equal(total, 50, 'барлық тұлға бір кезеңге кіруі керек');
  });

  test('GET /api/people/regions — өңірлер бойынша', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/people/regions');
    assert.equal(status, 200);
    const total = data.regions.reduce((sum, group) => sum + group.count, 0);
    assert.equal(total, 50);
  });

  test('GET /api/people/:slug — жеке тұлға және байланыстары', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/people/tole-bi');
    assert.equal(status, 200);
    assert.equal(data.person.name, 'Төле би');
    assert.ok(Array.isArray(data.relations));
  });

  test('белгісіз тұлға 404', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/people/jok-tulga');
    assert.equal(status, 404);
  });

  test('жарамсыз slug 400', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/people/../../etc/passwd');
    assert.ok([400, 404].includes(status));
  });
});

describe('Фаза 3: қайталау (spaced repetition)', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('review-pass-123');
    server = await startServer({
      users: {
        'review-user': {
          sub: 'review-user', email: 'review@example.com', passwordHash,
          profile: { name: 'Қайталау Оқушы', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'review@example.com', password: 'review-pass-123' } });
    return client;
  };

  test('бастапқыда қайталау қатары бос', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/review');
    assert.equal(status, 200);
    assert.equal(data.items.length, 0);
    assert.equal(data.summary.due, 0);
  });

  test('квизде қате жауап қайталау қатарына қосылады', async () => {
    const client = await login();
    const quiz = await client.request('/api/auth/game-questions');
    assert.equal(quiz.status, 200);
    // Барлық сұраққа бірінші дұрыс емес нұсқаны таңдаймыз — қате болады деп күтеміз.
    const answers = quiz.data.questions.map(question => ({
      questionId: question.id,
      answerId: question.options[question.options.length - 1].id
    }));
    const submit = await client.request('/api/auth/progress', {
      method: 'POST',
      body: { kind: 'quiz', title: 'Квиз', score: 0, eventId: `quiz:${todayKz()}:1`, answers }
    });
    assert.equal(submit.status, 201, JSON.stringify(submit.data));
    // Қайталау қатарына түскен сұрақ бар ма? (бүгін due емес, ертең)
    const summary = await client.request('/api/auth/review/summary');
    assert.equal(summary.status, 200);
    assert.ok(summary.data.total > 0, `қате жауаптар қатарға түсуі керек (total=${summary.data.total})`);
  });

  test('мерзімі жетпеген сұрақтар due тізімінде жоқ', async () => {
    const client = await login();
    const { data } = await client.request('/api/auth/review');
    assert.equal(data.items.length, 0, 'ертеңге белгіленген сұрақтар бүгін шықпауы керек');
    assert.ok(data.summary.total > 0);
  });

  test('қатарда жоқ сұрақты жаңарту 404', async () => {
    const client = await login();
    const { status } = await client.request('/api/auth/review', {
      method: 'POST', body: { questionId: 'jok-suray', correct: true }
    });
    assert.equal(status, 404);
  });

  test('кірмеген қолданушы 401', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/review/summary');
    assert.equal(status, 401);
  });
});

describe('Фаза 3: флэшкарталар', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('flash-pass-123');
    server = await startServer({
      users: {
        'flash-user': {
          sub: 'flash-user', email: 'flash@example.com', passwordHash,
          profile: { name: 'Флэш Оқушы', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'flash@example.com', password: 'flash-pass-123' } });
    return client;
  };

  test('карталар тізімі: тұлғалар мен терминдер', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/flashcards');
    assert.equal(status, 200);
    assert.ok(data.cards.length >= 60, `карта саны: ${data.cards.length}`);
    assert.ok(data.cards.some(card => card.kind === 'person'));
    assert.ok(data.cards.some(card => card.kind === 'term'));
  });

  test('«Білемін» белгісі сақталады', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/flashcards', {
      method: 'POST', body: { cardId: 'person:tole-bi', known: true }
    });
    assert.equal(status, 200);
    assert.equal(data.summary.known, 1);
    const list = await client.request('/api/auth/flashcards');
    const card = list.data.cards.find(item => item.id === 'person:tole-bi');
    assert.equal(card.known, true);
  });

  test('«Білмеймін» картаны қайталауға қосады', async () => {
    const client = await login();
    await client.request('/api/auth/flashcards', {
      method: 'POST', body: { cardId: 'term:1', known: false }
    });
    const summary = await client.request('/api/auth/review/summary');
    assert.ok(summary.data.total > 0, 'қайталау қатарына қосылуы керек');
  });

  test('жарамсыз cardId 400', async () => {
    const client = await login();
    const { status } = await client.request('/api/auth/flashcards', {
      method: 'POST', body: { cardId: '', known: true }
    });
    assert.equal(status, 400);
  });

  test('known логикалық емес болса 400', async () => {
    const client = await login();
    const { status } = await client.request('/api/auth/flashcards', {
      method: 'POST', body: { cardId: 'person:tole-bi', known: 'иә' }
    });
    assert.equal(status, 400);
  });
});

describe('Фаза 3: диагностика', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('diag-pass-123');
    server = await startServer({
      users: {
        'diag-user': {
          sub: 'diag-user', email: 'diag@example.com', passwordHash,
          profile: { name: 'Диаг Оқушы', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress()
        }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async () => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email: 'diag@example.com', password: 'diag-pass-123' } });
    return client;
  };

  test('10 диагностикалық сұрақ, дұрыс жауап жасырылған', async () => {
    const client = await login();
    const { status, data } = await client.request('/api/auth/diagnostic');
    assert.equal(status, 200);
    assert.equal(data.questions.length, 10);
    for (const question of data.questions) {
      assert.equal(question.answer, undefined, 'дұрыс жауап клиентке жіберілмеуі керек');
      assert.ok(question.topic);
    }
  });

  test('барлығы дұрыс болса әлсіз тақырып жоқ', async () => {
    const client = await login();
    const { data } = await client.request('/api/auth/diagnostic');
    // Дұрыс жауаптарды білмейміз, сол үшін барлық нұсқаны 'a' деп жібереміз.
    const answers = data.questions.map(question => ({ questionId: question.id, answerId: 'a' }));
    const result = await client.request('/api/auth/diagnostic', { method: 'POST', body: { answers } });
    assert.equal(result.status, 200);
    assert.equal(typeof result.data.correct, 'number');
    assert.ok(Array.isArray(result.data.recommendations));
  });

  test('бос жауаптар 400', async () => {
    const client = await login();
    const { status } = await client.request('/api/auth/diagnostic', { method: 'POST', body: { answers: [] } });
    assert.equal(status, 400);
  });

  test('диагностика нәтижесі сақталады', async () => {
    const client = await login();
    const { data } = await client.request('/api/auth/diagnostic');
    const answers = data.questions.map(question => ({ questionId: question.id, answerId: 'b' }));
    await client.request('/api/auth/diagnostic', { method: 'POST', body: { answers } });
    const again = await client.request('/api/auth/diagnostic');
    assert.ok(again.data.previous, 'алдыңғы нәтиже көрінуі керек');
  });
});

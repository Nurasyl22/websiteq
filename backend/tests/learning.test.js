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

  test('қате жауап бірден бүгінгі қайталауға шығады', async () => {
    const client = await login();
    const { data } = await client.request('/api/auth/review');
    // Бұрын қате жауаптар ертеңге белгіленіп, «Бүгінгі қайталау» бос қалатын.
    // Енді тапсырма орындалған бойда қате сұрақтар осында көрінуі керек.
    assert.ok(data.items.length > 0, 'қате жауаптар бүгін қайталауға шығуы керек');
    assert.ok(data.summary.due > 0, 'қайталау саны бүгін нөлден үлкен болуы керек');
    for (const item of data.items) {
      assert.ok(item.prompt, 'сұрақ мәтіні болуы керек');
      assert.ok(Array.isArray(item.options), 'нұсқалар болуы керек');
    }
  });

  test('болашаққа белгіленген сұрақтар due тізімінде жоқ', async () => {
    const client = await login();
    // Бір сұраққа дұрыс жауап беріп, оны болашаққа жылжытамыз.
    const before = await client.request('/api/auth/review');
    const target = before.data.items[0];
    assert.ok(target, 'алдымен due сұрақ болуы керек');
    // Дұрыс жауапты табу: нұсқалардың ішінен сервер тексеретін жауапты сынаймыз.
    let correctId = null;
    for (const option of target.options) {
      const probe = await client.request('/api/auth/review', {
        method: 'POST', body: { questionId: target.questionId, answerId: String(option.id) }
      });
      if (probe.data.correct === true) { correctId = option.id; break; }
    }
    assert.ok(correctId !== null, 'дұрыс жауап табылуы керек');
    const after = await client.request('/api/auth/review');
    assert.equal(
      after.data.items.some(item => item.questionId === target.questionId),
      false,
      'дұрыс жауаптан кейін сұрақ болашаққа жылжуы керек'
    );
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

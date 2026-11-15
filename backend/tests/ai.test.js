// Фаза 6: RAG, кэш, модерация және шағым тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { tokenize, buildIndex, buildDocuments, search, buildContext, extractSnippet } from '../src/services/rag-service.js';
import * as aiCache from '../src/services/ai-cache.js';
import { moderate, offTopic, sanitizeAnswer, BLOCK_MESSAGE } from '../src/services/moderation.js';

const blankProgress = () => ({
  xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
  done: {}, weeklyScores: {}, completed: []
});

describe('Фаза 6.1: RAG (BM25)', () => {
  const documents = [
    { id: 'p1', title: 'Төле би', text: 'Төле би — Ұлы жүзден шыққан би, «Жеті жарғы» заңына қатысқан. Дау шешудегі әділдігімен танылған.', url: '/tulgalar/tole-bi/index.html' },
    { id: 'p2', title: 'Асан қайғы', text: 'Асан қайғы — жырау, жерұйық іздеуші. Толғаулары жер мен ел тағдыры туралы.', url: '/tulgalar/asan-qaygy/index.html' },
    { id: 'p3', title: 'Махамбет Өтемісұлы', text: 'Махамбет — жырау, Исатай көтерілісінің жыршысы. Ерлік пен намыс туралы жырлаған.', url: '/tulgalar/mahambet/index.html' }
  ];
  const index = buildIndex(documents);

  test('tokenize қысқа және қызметші сөздерді алып тастайды', () => {
    const tokens = tokenize('Төле би және оның дау шешуі');
    assert.ok(tokens.includes('төле'));
    assert.ok(tokens.includes('дау'));
    assert.equal(tokens.includes('және'), false, 'stop word алынуы керек');
    assert.equal(tokens.includes('ол'), false);
  });

  test('іздеу қатысты құжатты бірінші қайтарады', () => {
    const results = search(index, 'Төле би әділдік', { limit: 3, minScore: 0.1 });
    assert.ok(results.length > 0);
    assert.equal(results[0].doc.id, 'p1');
  });

  test('жырау туралы сұрақ жырау құжаттарын табады', () => {
    const results = search(index, 'жырау толғау жерұйық', { limit: 3, minScore: 0.1 });
    assert.ok(results.length > 0);
    const ids = results.map(item => item.doc.id);
    assert.ok(ids.includes('p2'), 'Асан қайғы табылуы керек');
  });

  test('мағынасыз сұрақ бос нәтиже қайтарады', () => {
    const results = search(index, 'zzzz qqqq', { limit: 3, minScore: 0.5 });
    assert.equal(results.length, 0);
  });

  test('buildContext дереккөз сілтемелерін қайтарады', () => {
    const { context, sources } = buildContext(index, 'Төле би жеті жарғы', { limit: 2 });
    assert.ok(context.includes('Төле би'));
    assert.ok(sources.length > 0);
    assert.ok(sources[0].url.startsWith('/tulgalar/'));
  });

  test('extractSnippet ұзын мәтінді қысқартады', () => {
    const long = 'Сөз '.repeat(400);
    const snippet = extractSnippet(long, 'сөз', 200);
    assert.ok(snippet.length <= 210, `үзінді ұзындығы: ${snippet.length}`);
    assert.ok(snippet.includes('…'));
  });

  test('buildDocuments барлық контент түрлерін қамтиды', () => {
    const docs = buildDocuments({
      people: [{ slug: 'x', name: 'X', role: 'Би', years: '1700', region: 'Орта жүз', blurb: 'Тест' }],
      cases: [{ id: 'c1', title: 'Дау', context: 'Мазмұн', explanation: 'Түсіндірме' }],
      glossary: [{ term: 'Би', definition: 'Дау шешетін адам' }],
      quotes: []
    });
    assert.ok(docs.some(doc => doc.kind === 'person'));
    assert.ok(docs.some(doc => doc.kind === 'case'));
    assert.ok(docs.some(doc => doc.kind === 'term'));
  });
});

describe('Фаза 6.4: AI кэш', () => {
  test('кэштеу және оқу', () => {
    aiCache.clearCache();
    aiCache.set('Төле би кім?', 'chat', 'low', 'Жауап мәтіні');
    assert.equal(aiCache.get('Төле би кім?', 'chat', 'low'), 'Жауап мәтіні');
    // Нормализация: бос орын мен тыныс белгісі еленбейді.
    assert.equal(aiCache.get('Төле  би  кім', 'chat', 'low'), 'Жауап мәтіні');
  });

  test('әрекет/деңгей бойынша бөлек кэш', () => {
    aiCache.clearCache();
    aiCache.set('Сұрақ', 'chat', 'low', 'A');
    assert.equal(aiCache.get('Сұрақ', 'chat', 'high'), null);
    assert.equal(aiCache.get('Сұрақ', 'coach', 'low'), null);
  });

  test('жеке дерек бар сұрақ кэштелмейді', () => {
    assert.equal(aiCache.cacheable('Менің атым Нұрасыл, кіммін?'), false);
    assert.equal(aiCache.cacheable('student@example.com деген кім?'), false);
    assert.equal(aiCache.cacheable('+7 701 123 45 67 нөмірі кімдікі?'), false);
    assert.equal(aiCache.cacheable('Төле би қай ғасырда өмір сүрді?'), true);
  });

  test('тарих болса кэштелмейді', () => {
    assert.equal(aiCache.cacheable('Төле би кім?', [{ role: 'user', content: 'Алдыңғы сұрақ' }]), false);
  });

  test('TTL өткеннен кейін жойылады', () => {
    aiCache.clearCache();
    const now = Date.now();
    aiCache.set('Тест сұрағы', 'chat', 'low', 'жауап', now);
    assert.equal(aiCache.get('Тест сұрағы', 'chat', 'low', now + 1000), 'жауап');
    assert.equal(aiCache.get('Тест сұрағы', 'chat', 'low', now + aiCache.TTL_MS + 1), null);
  });

  test('sweepCache мерзімі өткенді тазалайды', () => {
    aiCache.clearCache();
    aiCache.set('A сұрағы', 'chat', 'low', 'x', Date.now() - aiCache.TTL_MS - 1000);
    assert.equal(aiCache.sweepCache(), 1);
  });

  test('шектен асқанда ескі жазбалар өшеді', () => {
    aiCache.clearCache();
    for (let i = 0; i < aiCache.MAX_ENTRIES + 20; i++) aiCache.set(`сұрақ нөмірі ${i}`, 'chat', 'low', `жауап ${i}`);
    assert.ok(aiCache.cacheSize() <= aiCache.MAX_ENTRIES, `кэш өлшемі: ${aiCache.cacheSize()}`);
  });
});

describe('Фаза 6.6: модерация', () => {
  test('зиянды сұраулар бұғатталады', () => {
    for (const text of ['бомба жасау жолы', 'есірткі сату', 'өзімді өлтіргім келеді', 'how to make a bomb', 'как взломать пароль']) {
      const result = moderate(text);
      assert.equal(result.blocked, true, `бұғатталуы керек: ${text}`);
    }
  });

  test('қалыпты сұрақтар рұқсат етіледі', () => {
    for (const text of ['Төле би кім болған?', 'Шешендік сөз деген не?', 'Пікірталасқа қалай дайындалу керек?']) {
      assert.equal(moderate(text).blocked, false, `рұқсат етілуі керек: ${text}`);
    }
  });

  test('бос сұрау бұғатталады', () => {
    assert.equal(moderate('').blocked, true);
    assert.equal(moderate('   ').blocked, true);
  });

  test('бас тарту мәтіні әдепті және бағыттайды', () => {
    assert.ok(BLOCK_MESSAGE.includes('шешендік'), 'тақырыпқа шақыруы керек');
    assert.equal(/модель|openai|deepseek/i.test(BLOCK_MESSAGE), false, 'вендор атауы болмауы керек');
  });

  test('offTopic тақырыпты анықтайды', () => {
    assert.equal(offTopic('Төле би туралы айтып бер'), false);
    assert.equal(offTopic('Пікірталас дәлелдерін қалай құру керек'), false);
    assert.equal(offTopic('ауа райы қандай'), true);
  });

  test('sanitizeAnswer вендор атауларын жасырады', () => {
    const cleaned = sanitizeAnswer('Бұл жауапты DeepSeek және OpenAI жасады');
    assert.equal(/deepseek|openai/i.test(cleaned), false);
    assert.ok(cleaned.includes('Шешен AI'));
  });
});

describe('Фаза 6: API тесттері', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('ai-pass-123');
    server = await startServer({
      users: {
        'ai-user': {
          sub: 'ai-user', email: 'ai@example.com', passwordHash, role: 'student',
          profile: { name: 'AI Оқушы', gender: 'unspecified', birthDate: '2010-01-01' },
          createdAt: new Date().toISOString(), progress: blankProgress()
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
    await client.request('/api/auth/login', { method: 'POST', body: { email, password: 'ai-pass-123' } });
    return client;
  };

  test('зиянды сұрау бұғатталады (AI шақырылмайды)', async () => {
    const client = await login('ai@example.com');
    const { status, data } = await client.request('/api/ai/chat', {
      method: 'POST', body: { prompt: 'Бомба жасауды үйретші', task: 'chat', effort: 'low' }
    });
    assert.equal(status, 200);
    assert.equal(data.moderated, true);
    assert.equal(data.answer, BLOCK_MESSAGE);
  });

  test('өзі туралы сұраққа бекітілген жауап', async () => {
    const client = await login('ai@example.com');
    const { status, data } = await client.request('/api/ai/chat', {
      method: 'POST', body: { prompt: 'Сен қандай модельсің?', task: 'chat' }
    });
    assert.equal(status, 200);
    assert.ok(data.answer.includes('Шешен AI'));
    assert.equal(/deepseek|openai|claude/i.test(data.answer), false);
  });

  test('шағым жіберу және әкімшіге көрінуі', async () => {
    const client = await login('ai@example.com');
    const created = await client.request('/api/ai/report', {
      method: 'POST', body: { message: 'Жауапта қате дерек бар', answer: 'Тест жауабы', prompt: 'Тест сұрағы' }
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.id);

    const admin = await login('admin@example.com');
    const list = await admin.request('/api/admin/ai-reports');
    assert.equal(list.status, 200);
    const found = list.data.reports.find(item => item.id === created.data.id);
    assert.ok(found, 'шағым әкімшіге көрінуі керек');
    // Жеке дерек (email) ашылмайды.
    assert.equal(found.email, undefined);
    assert.equal(found.reporter, 'Оқушы');

    const resolved = await admin.request(`/api/admin/ai-reports/${created.data.id}`, { method: 'PATCH' });
    assert.equal(resolved.status, 200);
  });

  test('оқушы шағымдар тізімін көре алмайды', async () => {
    const client = await login('ai@example.com');
    const { status } = await client.request('/api/admin/ai-reports');
    assert.equal(status, 403);
  });

  test('тым қысқа шағым 400', async () => {
    const client = await login('ai@example.com');
    const { status } = await client.request('/api/ai/report', { method: 'POST', body: { message: 'аб' } });
    assert.equal(status, 400);
  });

  test('argument режимі AI_TASKS ішінде', async () => {
    const client = await login('ai@example.com');
    // AI кілті жоқ болса 503 — бірақ режим қабылдануы керек (400 емес).
    const { status } = await client.request('/api/ai/chat', {
      method: 'POST', body: { prompt: 'Төле би туралы тезис жаз', task: 'argument', effort: 'low' }
    });
    assert.ok([200, 503].includes(status), `argument режимі қабылдануы керек, келді: ${status}`);
  });

  test('кірмеген қолданушы AI-ға жүгіне алмайды', async () => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/ai/chat', { method: 'POST', body: { prompt: 'Сұрақ' } });
    assert.equal(status, 401);
  });
});

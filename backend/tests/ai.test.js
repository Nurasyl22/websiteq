// Фаза 6: RAG, кэш, модерация және шағым тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { tokenize, buildIndex, buildDocuments, search, buildContext, extractSnippet } from '../src/services/rag-service.js';
import * as aiCache from '../src/services/ai-cache.js';
import { findFaqAnswer, normalizeFaqQuestion, FAQ_COUNT } from '../src/services/ai-faq.js';
import { moderate, offTopic, sanitizeAnswer, BLOCK_MESSAGE } from '../src/services/moderation.js';
import { resolveCustomProviders, customChatUrl, providerHeaders, providerList } from '../ai-service.js';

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

describe('AI жиі қойылатын сұрақтар', () => {
  test('тіркелген сұрақтарға дайын жауап табады', () => {
    assert.match(findFaqAnswer('Үш би кімдер?'), /Төле би, Қазыбек би және Әйтеке би/);
    assert.match(findFaqAnswer('Пікірталасқа қалай дайындалу керек'), /тезисіңді|тақырып/i);
    assert.ok(FAQ_COUNT >= 10);
  });

  test('тыныс белгілері мен артық бос орынға қарамайды, бірақ жуық сәйкестік жасамайды', () => {
    assert.equal(normalizeFaqQuestion('  Үш   би кімдер?! '), 'үш би кімдер');
    assert.equal(findFaqAnswer('Үш би кімдер?!'), findFaqAnswer('Үш би кімдер'));
    assert.equal(findFaqAnswer('Маған өзімнің пікірталас тақырыбыма көмектес'), null);
    assert.equal(findFaqAnswer('Төле би туралы жеке сұрағым бар'), null);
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

describe('Кастомный (OpenAI-үйлесімді) провайдер', () => {
  test('customChatUrl префикске /chat/completions жалғайды', () => {
    assert.equal(customChatUrl('https://api.deploy.com/api/v1'), 'https://api.deploy.com/api/v1/chat/completions');
    // Соңғы қиғаш сызықтар алынып тасталады.
    assert.equal(customChatUrl('https://api.deploy.com/api/v1///'), 'https://api.deploy.com/api/v1/chat/completions');
    // Толық жол қайталанбайды.
    assert.equal(customChatUrl('https://api.deploy.com/api/v1/chat/completions'), 'https://api.deploy.com/api/v1/chat/completions');
    // Схемасыз немесе бос мекенжай қабылданбайды.
    assert.equal(customChatUrl('api.deploy.com/api/v1'), '');
    assert.equal(customChatUrl(''), '');
    assert.equal(customChatUrl('ftp://x'), '');
  });

  test('AI_BASE_URL + AI_MODEL провайдер жасайды', () => {
    const list = resolveCustomProviders({
      AI_BASE_URL: 'https://api.deploy.com/api/v1',
      AI_API_KEY: 'DEPLOY_API_KEY',
      AI_MODEL: 'my-model'
    });
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Custom');
    assert.equal(list[0].url, 'https://api.deploy.com/api/v1/chat/completions');
    assert.equal(list[0].key, 'DEPLOY_API_KEY');
    assert.equal(list[0].model, 'my-model');
    assert.equal(list[0].kind, 'openai');
  });

  test('модельді үтірмен беруге болады (fallback тізбегі)', () => {
    const list = resolveCustomProviders({
      AI_BASE_URL: 'https://api.example.com/v1',
      AI_MODEL: 'big-model, small-model'
    });
    assert.deepEqual(list.map(item => item.model), ['big-model', 'small-model']);
  });

  test('кілтсіз провайдер рұқсат етіледі (жергілікті сервер)', () => {
    const list = resolveCustomProviders({
      AI_BASE_URL: 'http://localhost:11434/v1',
      AI_MODEL: 'llama3'
    });
    assert.equal(list.length, 1);
    assert.equal(list[0].key, '');
    const headers = providerHeaders(list[0]);
    assert.equal(headers.Authorization, undefined, 'кілт жоқ болса Authorization жіберілмеуі керек');
    assert.equal(headers['Content-Type'], 'application/json');
  });

  test('кілт бар болса Authorization жіберіледі', () => {
    const headers = providerHeaders({ name: 'Custom', key: 'secret-token' });
    assert.equal(headers.Authorization, 'Bearer secret-token');
  });

  test('модель немесе base URL жоқ болса провайдер қосылмайды', () => {
    assert.deepEqual(resolveCustomProviders({ AI_BASE_URL: 'https://api.example.com/v1' }), []);
    assert.deepEqual(resolveCustomProviders({ AI_MODEL: 'my-model' }), []);
    assert.deepEqual(resolveCustomProviders({}), []);
  });

  test('AI_PROVIDER_NAME атауды өзгертеді', () => {
    const list = resolveCustomProviders({
      AI_BASE_URL: 'https://api.example.com/v1',
      AI_MODEL: 'm',
      AI_PROVIDER_NAME: 'Deploy AI'
    });
    assert.equal(list[0].name, 'Deploy AI');
  });

  test('AI_STREAM=false ағынды өшіреді', () => {
    const base = { AI_BASE_URL: 'https://api.example.com/v1', AI_MODEL: 'm' };
    assert.equal(resolveCustomProviders(base)[0].stream, true);
    assert.equal(resolveCustomProviders({ ...base, AI_STREAM: 'false' })[0].stream, false);
    assert.equal(resolveCustomProviders({ ...base, AI_STREAM: 'off' })[0].stream, false);
  });

  test('тек кастомный провайдер қолданылады, басқа провайдер кілттері еленбейді', () => {
    const list = providerList({
      AI_BASE_URL: 'https://api.deploy.com/api/v1',
      AI_MODEL: 'my-model',
      DEEPSEEK_API_KEY: 'ignored-deep-key',
      OPENROUTER_API_KEY: 'ignored-or-key'
    });
    assert.deepEqual(list.map(item => item.name), ['Custom']);
    assert.deepEqual(list.map(item => item.model), ['my-model']);
  });

  test('кастомный провайдер жоқ болса басқа кілттер fallback қоспайды', () => {
    assert.deepEqual(providerList({ DEEPSEEK_API_KEY: 'ignored', OPENROUTER_API_KEY: 'ignored' }), []);
  });

  test('ешбір провайдер жоқ болса тізім бос', () => {
    assert.deepEqual(providerList({}), []);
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

  test('FAQ сұрағына дайын жауап беріледі (AI шақырылмайды)', async () => {
    const client = await login('ai@example.com');
    const { status, data } = await client.request('/api/ai/chat', {
      method: 'POST', body: { prompt: 'Үш би кімдер?', task: 'chat', effort: 'low' }
    });
    assert.equal(status, 200);
    assert.match(data.answer, /Төле би, Қазыбек би және Әйтеке би/);
    assert.equal(data.cached, true);
  });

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

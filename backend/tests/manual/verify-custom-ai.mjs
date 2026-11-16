// Кастомный AI провайдерін нақты ұштан-ұшқа тексеру (қолмен іске қосылады).
//   cd backend && node tests/manual/verify-custom-ai.mjs
// 1) OpenAI-үйлесімді жалған сервер көтеріледі.
// 2) Платформа сол мекенжайға AI_BASE_URL арқылы бағытталып іске қосылады.
// 3) Оқушы кіріп, /api/ai/chat-ты stream және stream емес режимде шақырады.
import { createServer } from 'node:http';
import { startServer, makeClient, hashPasswordForTest } from '../helpers.js';

const received = [];

const mock = createServer((req, res) => {
  let raw = '';
  req.on('data', chunk => { raw += chunk; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    received.push({
      url: req.url,
      auth: req.headers.authorization || null,
      model: body.model,
      stream: body.stream,
      hasSystem: typeof body.messages?.[0]?.content === 'string'
    });
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      for (const chunk of ['Сәлем', ', бұл ', 'кастомный ', 'жауап.']) {
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n');
      }
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'Сәлем, бұл кастомный жауап.' } }] }));
  });
});
await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
const mockUrl = `http://127.0.0.1:${mock.address().port}/api/v1`;
console.log('Mock OpenAI-үйлесімді сервер:', mockUrl);

const passwordHash = await hashPasswordForTest('test-pass-123');
const blankProgress = { xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] };
const server = await startServer({
  users: {
    u1: {
      sub: 'u1', email: 'u1@example.com', passwordHash, role: 'student',
      profile: { name: 'Тест', gender: 'unspecified', birthDate: '2010-01-01' },
      createdAt: new Date().toISOString(),
      progress: blankProgress
    },
    'admin-1': {
      sub: 'admin-1', email: 'admin@example.com', passwordHash, role: 'admin',
      profile: { name: 'Әкімші', gender: 'unspecified', birthDate: '1990-01-01' },
      createdAt: new Date().toISOString(),
      progress: blankProgress
    }
  },
  extraEnv: {
    AI_BASE_URL: mockUrl,
    AI_API_KEY: 'DEPLOY_API_KEY',
    AI_MODEL: 'my-custom-model',
    AI_PROVIDER_NAME: 'Deploy'
  }
});

try {
  const client = makeClient(server.base);
  await client.request('/api/auth/login', { method: 'POST', body: { email: 'u1@example.com', password: 'test-pass-123' } });

  const plain = await client.request('/api/ai/chat', {
    method: 'POST', body: { prompt: 'Төле би кім?', task: 'chat', effort: 'low' }
  });
  console.log('\n[ағынсыз] status:', plain.status, '| answer:', plain.data?.answer);

  const response = await fetch(`${server.base}/api/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: client.cookie },
    body: JSON.stringify({ prompt: 'Шешендік сөз деген не?', task: 'chat', effort: 'low', stream: true })
  });
  const sse = await response.text();
  const events = sse.split('\n').filter(line => line.startsWith('data:')).map(line => {
    try { return JSON.parse(line.slice(5)); } catch { return {}; }
  });
  const streamed = events.map(event => event.delta || '').join('');
  console.log('[ағынды] status:', response.status, '| answer:', streamed);

  const status = await client.request('/api/ai/status');
  console.log('\n[/api/ai/status]', JSON.stringify(status.data));

  // Әкімші health-інде кастомный провайдер атауы көрінуі керек (кілтсіз).
  const admin = makeClient(server.base);
  await admin.request('/api/auth/login', { method: 'POST', body: { email: 'admin@example.com', password: 'test-pass-123' } });
  const health = await admin.request('/api/health');
  console.log('[/api/health] aiProviders:', JSON.stringify(health.data?.detail?.aiProviders));
  console.log('[/api/health] жауапта кілт бар ма:', JSON.stringify(health.data).includes('DEPLOY_API_KEY'));
  console.log('\nМок серверге келген сұраулар:');
  for (const item of received) console.log('  ', JSON.stringify(item));

  const ok = plain.status === 200
    && String(plain.data.answer).includes('кастомный')
    && streamed.includes('кастомный')
    && status.data?.ready === true
    && (health.data?.detail?.aiProviders || []).includes('Deploy')
    && JSON.stringify(health.data).includes('DEPLOY_API_KEY') === false
    && received.length >= 2
    && received.every(item => item.auth === 'Bearer DEPLOY_API_KEY')
    && received.every(item => item.model === 'my-custom-model')
    && received.every(item => item.url === '/api/v1/chat/completions')
    && received.every(item => item.hasSystem);
  console.log('\n=== НӘТИЖЕ 1 (негізгі сценарий):', ok ? 'ӨТТІ' : 'СӘТСІЗ', '===');
  if (!ok) process.exitCode = 1;
} finally {
  await server.stop();
}

// ── 2-сценарий: AI_STREAM=false — провайдер SSE қолдамаса ──────────────────
received.length = 0;
const server2 = await startServer({
  users: {
    u1: {
      sub: 'u1', email: 'u1@example.com', passwordHash, role: 'student',
      profile: { name: 'Тест', gender: 'unspecified', birthDate: '2010-01-01' },
      createdAt: new Date().toISOString(),
      progress: { xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0, done: {}, weeklyScores: {}, completed: [] }
    }
  },
  extraEnv: {
    AI_BASE_URL: mockUrl,
    AI_API_KEY: 'DEPLOY_API_KEY',
    AI_MODEL: 'my-custom-model',
    AI_STREAM: 'false'
  }
});
try {
  const client = makeClient(server2.base);
  await client.request('/api/auth/login', { method: 'POST', body: { email: 'u1@example.com', password: 'test-pass-123' } });
  const response = await fetch(`${server2.base}/api/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: client.cookie },
    body: JSON.stringify({ prompt: 'Шешендік сөз деген не?', task: 'chat', effort: 'low', stream: true })
  });
  const sse = await response.text();
  const events = sse.split('\n').filter(line => line.startsWith('data:')).map(line => {
    try { return JSON.parse(line.slice(5)); } catch { return {}; }
  });
  const text = events.map(event => event.delta || '').join('');
  const askedWithoutStream = received.every(item => item.stream !== true);
  console.log('\n[AI_STREAM=false] status:', response.status, '| answer:', text.trim());
  console.log('[AI_STREAM=false] провайдерге stream жіберілді ме:', !askedWithoutStream);
  const ok2 = response.status === 200 && text.includes('кастомный') && askedWithoutStream;
  console.log('=== НӘТИЖЕ 2 (stream өшірулі):', ok2 ? 'ӨТТІ' : 'СӘТСІЗ', '===');
  if (!ok2) process.exitCode = 1;
} finally {
  await server2.stop();
  mock.close();
}


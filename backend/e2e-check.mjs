import { startServer, makeClient, hashPasswordForTest } from './tests/helpers.js';
import { blankProgress } from './src/models/user.js';

const passwordHash = await hashPasswordForTest('e2e-pass-123');
const server = await startServer({
  users: {
    'e2e-user': {
      sub: 'e2e-user', email: 'e2e@example.com', passwordHash,
      profile: { name: 'E2E', gender: 'unspecified', birthDate: '2010-01-01' },
      createdAt: new Date().toISOString(), progress: blankProgress()
    }
  }
});
try {
  const c = makeClient(server.base);
  await c.request('/api/auth/login', { method: 'POST', body: { email: 'e2e@example.com', password: 'e2e-pass-123' } });

  const g = await c.request('/api/auth/word-games?type=author');
  const qs = g.data.questions;
  console.log('AUTHOR GAME:', g.status, '| questions', qs.length);
  console.log('unique ids:', new Set(qs.map(q=>q.id)).size, '| unique prompts:', new Set(qs.map(q=>q.prompt)).size);
  console.log('all from quotes.json:', qs.every(q => q.id.startsWith('quote:')));
  console.log('no correct leak:', qs.every(q => !('correct' in q)));

  // All wrong
  const answers = qs.map(q => ({ id: q.id, value: q.options[0] }));
  const sub = await c.request('/api/auth/word-games', { method: 'POST', body: { type: 'author', answers } });
  console.log('SUBMIT:', sub.status, '| score', sub.data.score, '/', qs.length);

  const rev = await c.request('/api/auth/review');
  console.log('REVIEW:', rev.status, '| due items', rev.data.items.length, '| summary.due', rev.data.summary.due);

  // Answer one correctly using the option list
  const item = rev.data.items[0];
  let correctIdx = null;
  for (const opt of item.options) {
    const r = await c.request('/api/auth/review', { method: 'POST', body: { questionId: item.questionId, answerId: String(opt.id) } });
    if (r.data.correct === true) { correctIdx = opt.id; console.log('CORRECT REVIEW answer ->', opt.label, '| earned', r.data.earned, '| graduated', r.data.graduated); break; }
  }
  console.log('found correct option:', correctIdx !== null);

  // Continuation still works
  const g2 = await c.request('/api/auth/word-games?type=continuation');
  const q2 = g2.data.questions;
  console.log('CONTINUATION:', g2.status, '| questions', q2.length, '| unique prompts', new Set(q2.map(q=>q.prompt)).size);
} finally {
  await server.stop();
}

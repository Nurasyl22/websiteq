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

  // 1) Author game uses the 40-word collection, no duplicates
  const g = await c.request('/api/auth/word-games?type=author');
  console.log('AUTHOR GAME status', g.status, 'questions', g.data.questions?.length);
  const ids = g.data.questions.map(q => q.id);
  console.log('unique ids', new Set(ids).size, 'prompts unique', new Set(g.data.questions.map(q => q.prompt)).size);
  console.log('all ids are quotes', ids.every(id => id.startsWith('quote:')));
  console.log('option counts', g.data.questions.map(q => q.options.length).join(','));
  console.log('leaks correct answer?', g.data.questions.some(q => 'correct' in q));

  // Submit all-wrong answers -> review should be due immediately
  const answers = g.data.questions.map(q => ({ id: q.id, value: q.options.find(o => !q.prompt.includes(o)) ?? q.options[0] }));
  const sub = await c.request('/api/auth/word-games', { method: 'POST', body: { type: 'author', answers } });
  console.log('SUBMIT status', sub.status, 'score', sub.data.score, 'xp', sub.data.xp);

  const rev = await c.request('/api/auth/review');
  console.log('REVIEW status', rev.status, 'items', rev.data.items.length, 'summary', JSON.stringify(rev.data.summary));
  console.log('review kinds', [...new Set(rev.data.items.map(i => i.kind))].join(','));
  const first = rev.data.items[0];
  console.log('first item options', JSON.stringify(first?.options));
} finally {
  await server.stop();
}

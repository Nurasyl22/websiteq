import { startServer, makeClient, hashPasswordForTest } from './tests/helpers.js';
import { blankProgress } from './src/models/user.js';
import { writeFile } from 'node:fs/promises';

const passwordHash = await hashPasswordForTest('br-pass-123');
const server = await startServer({
  users: { 'br': { sub:'br', email:'br@example.com', passwordHash, profile:{name:'BR',gender:'unspecified',birthDate:'2010-01-01'}, createdAt:new Date().toISOString(), progress: blankProgress() } }
});
const c = makeClient(server.base);
await c.request('/api/auth/login', { method:'POST', body:{ email:'br@example.com', password:'br-pass-123' } });
await writeFile('br-session.txt', JSON.stringify({ base: server.base, cookie: c.cookie }), 'utf8');
console.log('READY ' + server.base);
await new Promise(r => { const t = setInterval(() => {}, 1000); setTimeout(() => { clearInterval(t); server.stop().then(() => process.exit(0)); }, 180000); });

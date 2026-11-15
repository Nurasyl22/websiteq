// Фаза 4: жетістіктер, лига, дуэль, жарыс және сертификат тесттері.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import { badgeMet, awardBadges, weeklyLeague, buildBadgeContext } from '../src/services/badge-service.js';
import { createRoom, joinRoom, startRoom, submitAnswer, roomState, getRoom, clearRooms, roomCode } from '../src/services/duel-service.js';

const blankProgress = (extra = {}) => ({
  xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
  done: {}, weeklyScores: {}, completed: [], ...extra
});

describe('Фаза 4: badge-service (бірлік)', () => {
  const catalog = [
    { id: 'b1', title: 'Алғашқы ойын', icon: '🏅', description: '', rule: { type: 'runs', min: 1 } },
    { id: 'b2', title: '10/10', icon: '🎯', description: '', rule: { type: 'best', min: 10 } },
    { id: 'b3', title: '7 күн', icon: '🌟', description: '', rule: { type: 'streak', min: 7 } }
  ];

  test('badgeMet ережелерді тексереді', () => {
    assert.equal(badgeMet({ type: 'runs', min: 1 }, { runs: 1 }), true);
    assert.equal(badgeMet({ type: 'runs', min: 2 }, { runs: 1 }), false);
    assert.equal(badgeMet({ type: 'best', min: 10 }, { best: 10 }), true);
    assert.equal(badgeMet({ type: 'streak', min: 7 }, { streak: 6 }), false);
    assert.equal(badgeMet(null, {}), false);
    assert.equal(badgeMet({ type: 'белгісіз' }, {}), false);
  });

  test('awardBadges тек жаңа белгілерді береді', () => {
    const user = { progress: blankProgress({ runs: 3, best: 10 }), badges: [] };
    const first = awardBadges(user, catalog);
    assert.equal(first.length, 2, `2 белгі күтілді, келді ${first.length}`);
    assert.deepEqual(first.map(item => item.id).sort(), ['b1', 'b2']);
    // Екінші рет қайталанбайды.
    const second = awardBadges(user, catalog);
    assert.equal(second.length, 0);
    assert.equal(user.badges.length, 2);
  });

  test('savedWords ережесі prefs-тен оқылады', () => {
    const user = { progress: blankProgress(), prefs: { savedWords: ['a', 'b', 'c'] }, badges: [] };
    const context = buildBadgeContext(user);
    assert.equal(context.savedWords, 3);
  });

  test('weeklyLeague реттейді және «мен» белгісін қояды', () => {
    const members = [
      { sub: 'a', name: 'Айгерім', weeklyXp: 50, xp: 200 },
      { sub: 'b', name: 'Нұрасыл', weeklyXp: 120, xp: 300 },
      { sub: 'c', name: 'Абдумади', weeklyXp: 0, xp: 10 }
    ];
    const league = weeklyLeague(members, '2026-W46', { selfSub: 'a' });
    assert.equal(league.members[0].name, 'Нұрасыл');
    assert.equal(league.members[0].rank, 1);
    assert.equal(league.members.find(item => item.me).name, 'Айгерім');
  });
});

describe('Фаза 4: duel-service (бірлік)', () => {
  test('бөлме коды 6 таңба, шатасатын әріптерсіз', () => {
    for (let i = 0; i < 20; i++) {
      const code = roomCode();
      assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/, `код: ${code}`);
    }
  });

  test('бөлме құру → қосылу → бастау → жауап', () => {
    clearRooms();
    const room = createRoom('host-1', 'Хост', ['q1', 'q2', 'q3']);
    assert.equal(room.status, 'waiting');
    const joined = joinRoom(room.code, 'guest-1', 'Қонақ');
    assert.ok(joined.room);
    assert.equal(joined.room.guest.name, 'Қонақ');

    const started = startRoom(room.code, 'host-1');
    assert.equal(started.room.status, 'active');

    const correctFor = id => ({ q1: 'a', q2: 'b', q3: 'c' }[id]);
    const hostAnswer = submitAnswer(room.code, 'host-1', { questionIndex: 0, answerId: 'a' }, correctFor);
    assert.equal(hostAnswer.correct, true);
    assert.equal(hostAnswer.room.host.score, 1);

    const guestAnswer = submitAnswer(room.code, 'guest-1', { questionIndex: 0, answerId: 'x' }, correctFor);
    assert.equal(guestAnswer.correct, false);
    // Екеуі де жауап берді → келесі сұраққа өтті.
    assert.equal(guestAnswer.room.currentIndex, 1);
  });

  test('қатысушы емес жауап бере алмайды', () => {
    clearRooms();
    const room = createRoom('host-1', 'Хост', ['q1']);
    joinRoom(room.code, 'guest-1', 'Қонақ');
    startRoom(room.code, 'host-1');
    const result = submitAnswer(room.code, 'stranger', { questionIndex: 0, answerId: 'a' }, () => 'a');
    assert.equal(result.status, 403);
  });

  test('екі ойыншы қосылмай бастау мүмкін емес', () => {
    clearRooms();
    const room = createRoom('host-1', 'Хост', ['q1']);
    const result = startRoom(room.code, 'host-1');
    assert.equal(result.status, 409);
  });

  test('соңғы сұрақтан кейін дуэль аяқталады', () => {
    clearRooms();
    const room = createRoom('host-1', 'Хост', ['q1']);
    joinRoom(room.code, 'guest-1', 'Қонақ');
    startRoom(room.code, 'host-1');
    submitAnswer(room.code, 'host-1', { questionIndex: 0, answerId: 'a' }, () => 'a');
    const last = submitAnswer(room.code, 'guest-1', { questionIndex: 0, answerId: 'b' }, () => 'a');
    assert.equal(last.room.status, 'finished');
  });

  test('roomState жауаптарды жасырады', () => {
    clearRooms();
    const room = createRoom('host-1', 'Хост', ['q1', 'q2']);
    const state = roomState(room);
    assert.equal(state.code, room.code);
    assert.equal(state.host.answers, undefined, 'жауаптар сыртқа шықпауы керек');
  });
});

describe('Фаза 4: API тесттері', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('game-pass-123');
    const progress = blankProgress({ runs: 2, best: 10, xp: 180, streak: 3 });
    server = await startServer({
      users: {
        'g1': { sub: 'g1', email: 'g1@example.com', passwordHash, profile: { name: 'Ойыншы Бір', gender: 'unspecified', birthDate: '2010-01-01' }, createdAt: new Date().toISOString(), progress },
        'g2': { sub: 'g2', email: 'g2@example.com', passwordHash, profile: { name: 'Ойыншы Екі', gender: 'unspecified', birthDate: '2010-01-01' }, createdAt: new Date().toISOString(), progress: blankProgress() }
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async (email) => {
    const client = makeClient(server.base);
    await client.request('/api/auth/login', { method: 'POST', body: { email, password: 'game-pass-123' } });
    return client;
  };

  test('GET /api/auth/badges — белгілер тізімі', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/badges');
    assert.equal(status, 200);
    assert.ok(data.badges.length >= 10);
    const earned = data.badges.filter(badge => badge.earned);
    assert.ok(earned.length >= 2, `кемінде 2 белгі күтілді, келді ${earned.length}`);
  });

  test('GET /api/auth/league — апталық рейтинг', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/league');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.members));
    assert.ok(data.week.match(/^\d{4}-\d{2}-\d{2}$/));
    // Жеке дерек (email, passwordHash) ашылмайды.
    for (const member of data.members) {
      assert.equal(member.email, undefined);
      assert.equal(member.passwordHash, undefined);
    }
  });

  test('дуэль: бөлме құру → қосылу → сұрақтар', async () => {
    const host = await login('g1@example.com');
    const guest = await login('g2@example.com');
    const created = await host.request('/api/duel', { method: 'POST' });
    assert.equal(created.status, 201);
    assert.match(created.data.roomCode, /^[A-Z0-9]{6}$/);

    const joined = await guest.request(`/api/duel/${created.data.roomCode}/join`, { method: 'POST' });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.guest.name, 'Ойыншы Екі');

    const started = await host.request(`/api/duel/${created.data.roomCode}/start`, { method: 'POST' });
    assert.equal(started.status, 200);
    assert.equal(started.data.status, 'active');

    const questions = await guest.request(`/api/duel/${created.data.roomCode}/questions`);
    assert.equal(questions.status, 200);
    assert.equal(questions.data.questions.length, 10);
    for (const question of questions.data.questions) {
      assert.equal(question.correct, undefined, 'дұрыс жауап жасырылуы керек');
    }
  });

  test('дуэль: бөлмеге бөтен адам қосыла алмайды', async () => {
    const host = await login('g1@example.com');
    const created = await host.request('/api/duel', { method: 'POST' });
    const other = await login('g2@example.com');
    // g2 бірінші болып қосылады (қонақ), содан кейін басқа біреу кіре алмайды.
    await other.request(`/api/duel/${created.data.roomCode}/join`, { method: 'POST' });
    const again = await host.request(`/api/duel/${created.data.roomCode}/join`, { method: 'POST' });
    assert.equal(again.status, 400, 'өз бөлмесіне қонақ ретінде кіру мүмкін емес');
  });

  test('сертификат: жасау және тексеру', async () => {
    const client = await login('g1@example.com');
    const created = await client.request('/api/auth/certificate', {
      method: 'POST', body: { rank: 'Шешен дәрежесі' }
    });
    assert.equal(created.status, 201);
    assert.match(created.data.id, /^[A-F0-9]{8,32}$/);

    // Кірусіз тексеру.
    const anonymous = makeClient(server.base);
    const verified = await anonymous.request(`/api/verify/${created.data.id}`);
    assert.equal(verified.status, 200);
    assert.equal(verified.data.valid, true);
    assert.equal(verified.data.holderName, 'Ойыншы Бір');
    // Жеке дерек ашылмайды.
    assert.equal(verified.data.email, undefined);
    assert.equal(verified.data.userId, undefined);
  });

  test('сертификат: жалған код 404', async () => {
    const client = makeClient(server.base);
    const { status, data } = await client.request('/api/verify/DEADBEEF');
    assert.equal(status, 404);
    assert.equal(data.valid, false);
  });

  test('сертификат беті HTML қайтарады', async () => {
    const client = await login('g1@example.com');
    const created = await client.request('/api/auth/certificate', { method: 'POST', body: { rank: 'Ізденуші' } });
    const page = await makeClient(server.base).request(`/verify/${created.data.id}`, { raw: true });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Сертификат расталды/);
  });

  test('шешендік жарыс: тым қысқа мәтін 400', async () => {
    const client = await login('g2@example.com');
    const { status } = await client.request('/api/auth/contest', {
      method: 'POST', body: { text: 'Қысқа мәтін.' }
    });
    assert.equal(status, 400);
  });

  test('шешендік жарыс: AI жоқ болса да нәтиже қайтарады', async () => {
    const client = await login('g2@example.com');
    const longText = 'Кіріспе. '.repeat(20) + 'Бұл мәтінде дәлел бар. ' + 'Қорытынды осылайша. '.repeat(10);
    const { status, data } = await client.request('/api/auth/contest', {
      method: 'POST', body: { text: longText, topic: 'Ел бірлігі' }
    });
    assert.equal(status, 201, JSON.stringify(data));
    assert.ok(typeof data.contest.score === 'number');
    assert.ok(data.contest.score >= 0 && data.contest.score <= 100);
  });

  test('жарыс аптасына бір рет', async () => {
    const client = await login('g2@example.com');
    const longText = 'Кіріспе. '.repeat(20) + 'Дәлел. ' + 'Қорытынды. '.repeat(20);
    const { status } = await client.request('/api/auth/contest', { method: 'POST', body: { text: longText } });
    assert.equal(status, 409);
  });

  test('тармақталған кейстер режимі толық дерек қайтарады', async () => {
    const client = await login('g1@example.com');
    const { status, data } = await client.request('/api/auth/cases?mode=branch');
    assert.equal(status, 200);
    assert.equal(data.mode, 'branch');
    for (const item of data.cases) {
      assert.ok(item.branches.length >= 2, `${item.id}: тармақтар болуы керек`);
      assert.ok(item.options.some(option => option.id === item.answer));
    }
  });

  test('әдепкі кейс режимі дұрыс жауапты жасырады', async () => {
    const client = await login('g1@example.com');
    const { data } = await client.request('/api/auth/cases');
    for (const item of data.cases) {
      assert.equal(item.answer, undefined);
      assert.equal(item.explanation, undefined);
    }
  });
});

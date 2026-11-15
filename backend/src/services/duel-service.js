// ============================================================================
//  Фаза 4: дуэль режимі.
//
//  Екі оқушы бөлме коды арқылы қосылып, бір квизді ойнайды.
//  Нақты уақыт — SSE (Server-Sent Events) арқылы; сыртқы кітапхана жоқ.
//  Бөлмелер жадта сақталады (бір инстанс үшін жеткілікті).
//
//  Ағым:
//    1) host  POST /api/duel           → { roomCode }
//    2) guest POST /api/duel/:code/join
//    3) екеуі GET  /api/duel/:code/events (SSE) — күй өзгерісін алады
//    4) host  POST /api/duel/:code/start
//    5) екеуі POST /api/duel/:code/answer
//    6) дуэль аяқталады → нәтиже екі жаққа да жіберіледі
// ============================================================================
import { randomInt } from 'node:crypto';

const ROOMS = new Map();
const ROOM_TTL_MS = 30 * 60 * 1000;   // 30 минут
const QUESTION_COUNT = 10;
const ANSWER_TIMEOUT_MS = 30 * 1000;

/** Бөлме коды: 6 таңба, шатасатын әріптерсіз (O/0, I/1 жоқ). */
export function roomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let index = 0; index < 6; index++) code += alphabet[randomInt(alphabet.length)];
  return code;
}

/** Бөлме құрады. */
export function createRoom(hostSub, hostName, questionIds, { now = Date.now() } = {}) {
  const code = roomCode();
  const room = {
    code,
    host: { sub: hostSub, name: hostName, score: 0, answers: 0 },
    guest: null,
    questionIds: questionIds.slice(0, QUESTION_COUNT),
    status: 'waiting',
    createdAt: now,
    expiresAt: now + ROOM_TTL_MS,
    currentIndex: 0,
    listeners: new Set()
  };
  ROOMS.set(code, room);
  return room;
}

/** Бөлмені табады (мерзімі өткендерді тазартып). */
export function getRoom(code, now = Date.now()) {
  const room = ROOMS.get(String(code || '').toUpperCase());
  if (!room) return null;
  if (room.expiresAt < now) { ROOMS.delete(room.code); return null; }
  return room;
}

/** Қонақты қосады. */
export function joinRoom(code, guestSub, guestName, now = Date.now()) {
  const room = getRoom(code, now);
  if (!room) return { error: 'Бөлме табылмады немесе мерзімі өтті.', status: 404 };
  if (room.host.sub === guestSub) return { error: 'Өз бөлмеңізге қонақ ретінде кіре алмайсыз.', status: 400 };
  if (room.guest && room.guest.sub !== guestSub) return { error: 'Бұл бөлмеде қонақ бар.', status: 409 };
  if (room.status === 'finished') return { error: 'Бұл дуэль аяқталған.', status: 409 };
  room.guest = { sub: guestSub, name: guestName, score: 0, answers: 0 };
  broadcast(room, 'joined', roomState(room));
  return { room };
}

/** Хост дуэльді бастайды. */
export function startRoom(code, hostSub) {
  const room = getRoom(code);
  if (!room) return { error: 'Бөлме табылмады.', status: 404 };
  if (room.host.sub !== hostSub) return { error: 'Тек бөлме иесі бастай алады.', status: 403 };
  if (!room.guest) return { error: 'Қарсылас қосылуын күтіңіз.', status: 409 };
  if (room.status === 'active') return { room };
  room.status = 'active';
  room.startedAt = Date.now();
  room.currentIndex = 0;
  broadcast(room, 'started', roomState(room));
  return { room };
}

/**
 * Жауапты қабылдайды.
 * @param {string} side 'host' | 'guest'
 */
export function submitAnswer(code, sub, { questionIndex, answerId }, correctAnswerFor) {
  const room = getRoom(code);
  if (!room) return { error: 'Бөлме табылмады.', status: 404 };
  if (room.status !== 'active') return { error: 'Дуэль басталмаған.', status: 409 };
  const side = room.host.sub === sub ? 'host' : room.guest?.sub === sub ? 'guest' : null;
  if (!side) return { error: 'Сіз бұл бөлмеге қатысушы емессіз.', status: 403 };
  const player = room[side];
  if (player.answeredIndex === questionIndex) return { room, side, alreadyAnswered: true };
  const questionId = room.questionIds[questionIndex];
  if (!questionId) return { error: 'Сұрақ табылмады.', status: 400 };
  const correct = answerId === correctAnswerFor(questionId);
  if (correct) player.score += 1;
  player.answers += 1;
  player.answeredIndex = questionIndex;

  const bothAnswered = room.host.answeredIndex === questionIndex && room.guest?.answeredIndex === questionIndex;
  if (bothAnswered) {
    room.currentIndex = questionIndex + 1;
    room.host.answeredIndex = room.guest.answeredIndex = -1;
    if (room.currentIndex >= room.questionIds.length) {
      room.status = 'finished';
      room.finishedAt = Date.now();
    }
  }
  broadcast(room, bothAnswered ? 'next' : 'answer', roomState(room));
  return { room, side, correct };
}

/** Клиентке жіберілетін күй (жауаптар жасырылады). */
export function roomState(room) {
  return {
    code: room.code,
    status: room.status,
    currentIndex: room.currentIndex,
    total: room.questionIds.length,
    host: { name: room.host.name, score: room.host.score, ready: room.host.answeredIndex >= 0 },
    guest: room.guest ? { name: room.guest.name, score: room.guest.score, ready: room.guest.answeredIndex >= 0 } : null,
    expiresAt: room.expiresAt
  };
}

/** Барлық SSE тыңдаушыларға оқиға жібереді. */
export function broadcast(room, event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const listener of room.listeners) {
    try { listener.write(frame); } catch { room.listeners.delete(listener); }
  }
}

/** SSE қосылымын тіркейді. */
export function subscribe(room, res) {
  room.listeners.add(res);
  res.write(`retry: 3000\n\n`);
  broadcast(room, 'state', roomState(room));
  const heartbeat = setInterval(() => {
    try { res.write(': keep-alive\n\n'); } catch { /* үзілді */ }
  }, 25000);
  return () => { clearInterval(heartbeat); room.listeners.delete(res); };
}

/** Мерзімі өткен бөлмелерді тазалайды. */
export function sweepRooms(now = Date.now()) {
  let removed = 0;
  for (const [code, room] of ROOMS) {
    if (room.expiresAt < now) {
      for (const listener of room.listeners) { try { listener.end(); } catch { /* ignore */ } }
      ROOMS.delete(code);
      removed += 1;
    }
  }
  return removed;
}

/** Тек тесттер үшін. */
export function clearRooms() { ROOMS.clear(); }
export function roomCount() { return ROOMS.size; }
export { QUESTION_COUNT, ANSWER_TIMEOUT_MS };

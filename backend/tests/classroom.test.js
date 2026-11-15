// Фаза 5: мұғалім кабинетінің тесттері (рөлдер, сыныптар, тапсырмалар, CSV, жеке дерек).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeClient, hashPasswordForTest } from './helpers.js';
import {
  roleOf, joinCode, createClass, classByCode, addMember, removeMember,
  classRoster, createAssignment, setAssignmentStatus, assignmentReport, rosterCsv,
  classWeakTopics, teacherClasses
} from '../src/services/class-service.js';

const blankProgress = (extra = {}) => ({
  xp: 0, runs: 0, best: 0, streak: 0, lastActiveDate: '', dailyXpDate: '', dailyXp: 0,
  done: {}, weeklyScores: {}, completed: [], ...extra
});

describe('Фаза 5: class-service (бірлік)', () => {
  test('roleOf: әкімші email тізімі басым', () => {
    const admins = new Set(['admin@example.com']);
    assert.equal(roleOf({ email: 'admin@example.com', role: 'student' }, admins), 'admin');
    assert.equal(roleOf({ email: 'teacher@example.com', role: 'teacher' }, admins), 'teacher');
    assert.equal(roleOf({ email: 'student@example.com' }, admins), 'student');
    assert.equal(roleOf(null, admins), 'student');
  });

  test('joinCode шатасатын әріптерсіз және бірегей', () => {
    const existing = new Set();
    for (let i = 0; i < 50; i++) {
      const code = joinCode(existing);
      assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/, `код: ${code}`);
      assert.equal(existing.has(code), false);
      existing.add(code);
    }
  });

  test('сынып құру және код бойынша табу', () => {
    const db = { users: {} };
    const classroom = createClass(db, { teacherId: 't1', name: '8 «Ә»', school: '№1 мектеп' });
    assert.ok(classroom.joinCode);
    assert.equal(classByCode(db, classroom.joinCode.toLowerCase()).id, classroom.id);
    assert.equal(classByCode(db, 'ЖОҚ123'), null);
  });

  test('мүше қосу/шығару идемпотентті', () => {
    const db = { users: {} };
    const classroom = createClass(db, { teacherId: 't1', name: 'Тест' });
    assert.deepEqual(addMember(db, classroom.id, 's1'), { added: true });
    assert.deepEqual(addMember(db, classroom.id, 's1'), { alreadyMember: true });
    assert.equal(removeMember(db, classroom.id, 's1'), true);
    assert.equal(removeMember(db, classroom.id, 's1'), false);
  });

  test('classRoster жеке деректі (email) қайтармайды', () => {
    const db = {
      users: {
        s1: { sub: 's1', email: 'secret@example.com', profile: { name: 'Айгерім' }, progress: blankProgress({ xp: 120, best: 9 }) }
      }
    };
    const classroom = createClass(db, { teacherId: 't1', name: 'Тест' });
    addMember(db, classroom.id, 's1');
    const rows = classRoster(db, classroom.id, { weekStart: '2026-01-01', today: '2026-01-15' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'Айгерім');
    assert.equal(rows[0].xp, 120);
    assert.equal(rows[0].email, undefined, 'email мұғалімге көрінбеуі керек');
    assert.equal(rows[0].passwordHash, undefined);
  });

  test('CSV экспорт BOM-мен және дұрыс жолдармен', () => {
    const rows = [{ name: 'Айгерім "А"', xp: 120, runs: 3, best: 9, streak: 2, weeklyXp: 50, lastActiveDate: '2026-01-15' }];
    const csv = rosterCsv(rows);
    assert.ok(csv.startsWith('\uFEFF'), 'Excel үшін BOM болуы керек');
    assert.ok(csv.includes('"Айгерім ""А"""'), 'тырнақша escape болуы керек');
    assert.ok(csv.includes('XP'), 'тақырып жолы болуы керек');
  });

  test('тапсырма жасау және есеп', () => {
    const db = { users: { s1: { sub: 's1', profile: { name: 'Оқушы' } } } };
    const classroom = createClass(db, { teacherId: 't1', name: 'Тест' });
    addMember(db, classroom.id, 's1');
    const assignment = createAssignment(db, { classId: classroom.id, teacherId: 't1', kind: 'quiz', title: 'Квиз 1' });
    setAssignmentStatus(db, assignment.id, 's1', 'done', { score: 90 });
    const report = assignmentReport(db, assignment.id);
    assert.equal(report.rows[0].status, 'done');
    assert.equal(report.rows[0].score, 90);
  });

  test('жарамсыз тапсырма түрі quiz-ке түседі', () => {
    const db = { users: {} };
    const classroom = createClass(db, { teacherId: 't1', name: 'Тест' });
    const assignment = createAssignment(db, { classId: classroom.id, teacherId: 't1', kind: 'қате', title: 'X' });
    assert.equal(assignment.kind, 'quiz');
  });

  test('classWeakTopics жинақтайды', () => {
    const topics = classWeakTopics([
      { weakTopics: ['билер', 'тарих'] },
      { weakTopics: ['билер'] },
      { weakTopics: [] }
    ]);
    assert.equal(topics[0].topic, 'билер');
    assert.equal(topics[0].count, 2);
  });

  test('teacherClasses тек өз сыныптарын қайтарады', () => {
    const db = { users: {} };
    createClass(db, { teacherId: 't1', name: 'Менің сыныбым' });
    createClass(db, { teacherId: 't2', name: 'Басқа сынып' });
    const list = teacherClasses(db, 't1');
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Менің сыныбым');
  });
});

describe('Фаза 5: API тесттері', () => {
  let server;
  before(async () => {
    const passwordHash = await hashPasswordForTest('class-pass-123');
    const mk = (sub, email, name, role = 'student', progress = blankProgress()) => ({
      sub, email, passwordHash, role,
      profile: { name, gender: 'unspecified', birthDate: '2010-01-01' },
      createdAt: new Date().toISOString(), progress
    });
    server = await startServer({
      users: {
        'admin-1': mk('admin-1', 'admin@example.com', 'Әкімші', 'admin'),
        'teacher-1': mk('teacher-1', 'teacher@example.com', 'Мұғалім', 'teacher'),
        'student-1': mk('student-1', 'student@example.com', 'Оқушы Бір', 'student', blankProgress({ xp: 150, best: 8 })),
        'student-2': mk('student-2', 'student2@example.com', 'Оқушы Екі', 'student', blankProgress({ xp: 40 }))
      }
    });
  });
  after(async () => { await server?.stop(); });

  const login = async email => {
    const client = makeClient(server.base);
    const { status } = await client.request('/api/auth/login', { method: 'POST', body: { email, password: 'class-pass-123' } });
    assert.equal(status, 200, `${email} кіру сәтсіз`);
    return client;
  };

  test('рөл анықтау: admin, teacher, student', async () => {
    assert.equal((await (await login('admin@example.com')).request('/api/auth/role')).data.role, 'admin');
    assert.equal((await (await login('teacher@example.com')).request('/api/auth/role')).data.role, 'teacher');
    assert.equal((await (await login('student@example.com')).request('/api/auth/role')).data.role, 'student');
  });

  test('оқушы сынып құра алмайды (403)', async () => {
    const client = await login('student@example.com');
    const { status } = await client.request('/api/auth/classes', { method: 'POST', body: { name: 'Менің сыныбым' } });
    assert.equal(status, 403);
  });

  test('мұғалім сынып құрып, оқушы кодпен қосылады', async () => {
    const teacher = await login('teacher@example.com');
    const created = await teacher.request('/api/auth/classes', { method: 'POST', body: { name: '8 «Ә»', school: '№1 мектеп' } });
    assert.equal(created.status, 201);
    const code = created.data.class.joinCode;
    assert.match(code, /^[A-Z0-9]{6}$/);

    const student = await login('student@example.com');
    const joined = await student.request('/api/auth/classes/join', { method: 'POST', body: { code: code.toLowerCase() } });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.class.name, '8 «Ә»');
    // Оқушы қандай деректері көрінетінін білуі керек (Фаза 5.5).
    assert.ok(joined.data.privacy.teacherDoesNotSee.includes('Gmail мекенжайы'));
    assert.ok(joined.data.privacy.teacherSees.includes('XP'));
  });

  test('мұғалім roster көреді, email көрінбейді', async () => {
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const classId = classes.data.classes[0].id;
    const detail = await teacher.request(`/api/auth/classes/${classId}`);
    assert.equal(detail.status, 200);
    assert.ok(detail.data.rows.length >= 1);
    for (const row of detail.data.rows) {
      assert.equal(row.email, undefined, 'мұғалім email көрмеуі керек');
      assert.equal(row.passwordHash, undefined);
    }
    assert.equal(detail.data.class.joinCode, classes.data.classes[0].joinCode);
  });

  test('бөтен мұғалім сыныпты көре алмайды', async () => {
    // Басқа мұғалім жасаймыз.
    const admin = await login('admin@example.com');
    await admin.request('/api/admin/role', { method: 'POST', body: { sub: 'student-2', role: 'teacher' } });
    const otherTeacher = await login('student2@example.com');
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const classId = classes.data.classes[0].id;
    const forbidden = await otherTeacher.request(`/api/auth/classes/${classId}`);
    assert.equal(forbidden.status, 403);
  });

  test('тапсырма беру және оқушыға көрінуі', async () => {
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const classId = classes.data.classes[0].id;
    const created = await teacher.request(`/api/auth/classes/${classId}/assignments`, {
      method: 'POST',
      body: { kind: 'quiz', title: 'Төле би квизі', instructions: '10 сұрақ', dueAt: '2026-12-31T23:59:00.000Z', targetRef: 'tole-bi' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.assignment.kind, 'quiz');

    const student = await login('student@example.com');
    const mine = await student.request('/api/auth/assignments');
    assert.equal(mine.status, 200);
    const found = mine.data.assignments.find(item => item.title === 'Төле би квизі');
    assert.ok(found, 'оқушы тапсырманы көруі керек');
    assert.equal(found.status, 'pending');
    assert.equal(found.teacherName, 'Мұғалім');
  });

  test('оқушы тапсырманы орындалды деп белгілейді', async () => {
    const student = await login('student@example.com');
    const mine = await student.request('/api/auth/assignments');
    const target = mine.data.assignments[0];
    const updated = await student.request('/api/auth/assignments', {
      method: 'POST', body: { assignmentId: target.id, status: 'done' }
    });
    assert.equal(updated.status, 200);
    const after = await student.request('/api/auth/assignments');
    const found = after.data.assignments.find(item => item.id === target.id);
    assert.equal(found.status, 'done');
  });

  test('мұғалім тапсырма есебін көреді', async () => {
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const classId = classes.data.classes[0].id;
    const list = await teacher.request(`/api/auth/assignments?class=${classId}`);
    assert.equal(list.status, 200);
    const assignment = list.data.assignments[0];
    assert.ok(assignment.doneCount >= 1, 'орындалған тапсырма саны болуы керек');
    const report = await teacher.request(`/api/auth/assignments/${assignment.id}`);
    assert.equal(report.status, 200);
    assert.ok(report.data.rows.length >= 1);
  });

  test('оқушы бөтен тапсырманың есебін көре алмайды', async () => {
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const list = await teacher.request(`/api/auth/assignments?class=${classes.data.classes[0].id}`);
    const assignmentId = list.data.assignments[0].id;
    const student = await login('student@example.com');
    const { status } = await student.request(`/api/auth/assignments/${assignmentId}`);
    assert.equal(status, 403);
  });

  test('CSV экспорт мұғалімге қолжетімді', async () => {
    const teacher = await login('teacher@example.com');
    const classes = await teacher.request('/api/auth/classes');
    const response = await teacher.request(`/api/auth/classes/${classes.data.classes[0].id}/export.csv`, { raw: true });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/csv/);
    assert.match(response.headers.get('content-disposition'), /attachment/);
    // fetch().text() BOM-ды жұтады, сол үшін байттарды тікелей тексереміз.
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(bytes[0], 0xEF, 'UTF-8 BOM бірінші байты (EF)');
    assert.equal(bytes[1], 0xBB, 'UTF-8 BOM екінші байты (BB)');
    assert.equal(bytes[2], 0xBF, 'UTF-8 BOM үшінші байты (BF)');
    const text = new TextDecoder('utf-8').decode(bytes);
    assert.match(text, /Аты-жөні/);
  });

  test('оқушы CSV жүктей алмайды', async () => {
    const student = await login('student@example.com');
    const classes = await student.request('/api/auth/classes');
    const classId = classes.data.classes[0].id;
    const { status } = await student.request(`/api/auth/classes/${classId}/export.csv`);
    assert.equal(status, 403);
  });

  test('әкімші мұғалім рөлін бере алады, оқушы бере алмайды', async () => {
    const admin = await login('admin@example.com');
    const granted = await admin.request('/api/admin/role', { method: 'POST', body: { sub: 'student-1', role: 'teacher' } });
    assert.equal(granted.status, 200);
    assert.equal(granted.data.role, 'teacher');

    const student = await login('student@example.com');
    const denied = await student.request('/api/admin/role', { method: 'POST', body: { sub: 'student-2', role: 'admin' } });
    assert.equal(denied.status, 403);
  });

  test('ADMIN_EMAILS аккаунтының рөлін төмендетуге болмайды', async () => {
    const admin = await login('admin@example.com');
    const { status } = await admin.request('/api/admin/role', { method: 'POST', body: { sub: 'admin-1', role: 'student' } });
    assert.equal(status, 400);
  });

  test('бөтен сыныпқа қосылу мүмкін емес операциялар оқушыға жабық', async () => {
    const teacher = await login('teacher@example.com');
    const teacherClassesList = await teacher.request('/api/auth/classes');
    const classId = teacherClassesList.data.classes[0].id;
    // student-2 — әлі мұғалім емес, сыныпқа мүше емес.
    const outsider = await login('student2@example.com');
    // Мүше болмаған оқушы сынып деректерін көре алмайды.
    const denied = await outsider.request(`/api/auth/classes/${classId}`);
    assert.equal(denied.status, 403);
    // Мүше болмаған оқушы тапсырма да бере алмайды.
    const { status } = await outsider.request(`/api/auth/classes/${classId}/assignments`, {
      method: 'POST', body: { kind: 'quiz', title: 'Менің тапсырмам' }
    });
    assert.equal(status, 403);
  });
});

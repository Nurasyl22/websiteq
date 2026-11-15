// ============================================================================
//  Фаза 5: мұғалім кабинетінің дерек қабаты.
//
//  Рөлдер: student → teacher → admin. Мұғалім рөлін тек әкімші береді.
//  Сыныпқа оқушылар код арқылы қосылады.
//
//  Дерек `userDb` ішінде сақталады (JSONB режиміне сыйымды):
//    classes: { [classId]: { id, teacherId, name, joinCode, school, createdAt, archived } }
//    classMembers: { [classId]: [sub, ...] }
//    assignments: { [assignmentId]: { id, classId, teacherId, kind, targetRef, title, instructions, dueAt, createdAt } }
//    assignmentStatus: { [assignmentId]: { [sub]: { status, score, completedAt, updatedAt } } }
// ============================================================================

export const ROLES = ['student', 'teacher', 'admin'];
export const ASSIGNMENT_KINDS = ['quiz', 'person', 'debate', 'flashcards'];

/** Қолданушы рөлі (әкімші email тізіміне сәйкес келсе — admin). */
export function roleOf(user, adminEmails) {
  if (!user) return 'student';
  if (user.email && adminEmails?.has?.(String(user.email).toLowerCase())) return 'admin';
  return ROLES.includes(user.role) ? user.role : 'student';
}

/** Қосу кодын жасайды: 6 таңба, шатасатын әріптерсіз. */
export function joinCode(existing = new Set(), random = Math.random) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let index = 0; index < 6; index++) code += alphabet[Math.floor(random() * alphabet.length)];
    if (!existing.has(code)) return code;
  }
  // Соңғы шара: уақытқа негізделген код.
  return `C${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

/** Сынып жасау. */
export function createClass(userDb, { teacherId, name, school }, now = new Date()) {
  userDb.classes ||= {};
  const existingCodes = new Set(Object.values(userDb.classes).map(item => item.joinCode));
  const id = `class-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const classroom = {
    id,
    teacherId,
    name: String(name).slice(0, 80),
    school: String(school || '').slice(0, 120),
    joinCode: joinCode(existingCodes),
    createdAt: now.toISOString(),
    archived: false
  };
  userDb.classes[id] = classroom;
  userDb.classMembers ||= {};
  userDb.classMembers[id] = [];
  return classroom;
}

/** Код бойынша сынып табады. */
export function classByCode(userDb, code) {
  const target = String(code || '').trim().toUpperCase();
  return Object.values(userDb.classes || {}).find(item => item.joinCode === target) || null;
}

/** Оқушыны сыныпқа қосады. */
export function addMember(userDb, classId, sub) {
  userDb.classMembers ||= {};
  userDb.classMembers[classId] ||= [];
  if (userDb.classMembers[classId].includes(sub)) return { alreadyMember: true };
  userDb.classMembers[classId].push(sub);
  return { added: true };
}

/** Оқушыны сыныптан шығарады. */
export function removeMember(userDb, classId, sub) {
  const list = userDb.classMembers?.[classId] || [];
  const index = list.indexOf(sub);
  if (index < 0) return false;
  list.splice(index, 1);
  return true;
}

/** Сыныптағы оқушылар тізімі (мұғалім көретін қауіпсіз пішім). */
export function classRoster(userDb, classId, { weekStart = null, today = null } = {}) {
  const members = userDb.classMembers?.[classId] || [];
  return members
    .map(sub => userDb.users[sub])
    .filter(Boolean)
    .map(account => {
      const progress = account.progress || {};
      const completed = Array.isArray(progress.completed) ? progress.completed : [];
      const weeklyXp = weekStart
        ? completed.filter(item => typeof item.date === 'string' && item.date >= weekStart)
            .reduce((sum, item) => sum + (Number(item.xp) || 0), 0)
        : 0;
      return {
        sub: account.sub,
        name: account.profile?.name || 'Оқушы',
        xp: Number(progress.xp) || 0,
        runs: Number(progress.runs) || 0,
        best: Number(progress.best) || 0,
        streak: Number(progress.streak) || 0,
        weeklyXp,
        lastActiveDate: progress.lastActiveDate || null,
        // Мұғалім email-ді көрмейді: жеке деректі минимизациялау.
        activeToday: today ? progress.lastActiveDate === today : false,
        weakTopics: account.learning?.diagnostic?.weakTopics || []
      };
    })
    .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name, 'kk'));
}

/** Тапсырма жасау. */
export function createAssignment(userDb, { classId, teacherId, kind, title, instructions, dueAt, targetRef }, now = new Date()) {
  userDb.assignments ||= {};
  const id = `asg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const assignment = {
    id,
    classId,
    teacherId,
    kind: ASSIGNMENT_KINDS.includes(kind) ? kind : 'quiz',
    targetRef: targetRef ? String(targetRef).slice(0, 80) : null,
    title: String(title).slice(0, 120),
    instructions: String(instructions || '').slice(0, 1000),
    dueAt: dueAt || null,
    createdAt: now.toISOString()
  };
  userDb.assignments[id] = assignment;
  return assignment;
}

/** Оқушының тапсырма күйін жаңартады. */
export function setAssignmentStatus(userDb, assignmentId, sub, status, { score = null } = {}) {
  userDb.assignmentStatus ||= {};
  userDb.assignmentStatus[assignmentId] ||= {};
  const previous = userDb.assignmentStatus[assignmentId][sub] || {};
  userDb.assignmentStatus[assignmentId][sub] = {
    status,
    score: score ?? previous.score ?? null,
    completedAt: status === 'done' ? new Date().toISOString() : previous.completedAt || null,
    updatedAt: new Date().toISOString()
  };
  return userDb.assignmentStatus[assignmentId][sub];
}

/** Тапсырма бойынша орындалу күйі (мұғалім көрінісі). */
export function assignmentReport(userDb, assignmentId) {
  const assignment = userDb.assignments?.[assignmentId];
  if (!assignment) return null;
  const members = userDb.classMembers?.[assignment.classId] || [];
  const statuses = userDb.assignmentStatus?.[assignmentId] || {};
  return {
    assignment,
    rows: members.map(sub => {
      const account = userDb.users[sub];
      const state = statuses[sub] || {};
      return {
        sub,
        name: account?.profile?.name || 'Оқушы',
        status: state.status || 'pending',
        score: state.score ?? null,
        completedAt: state.completedAt || null
      };
    })
  };
}

/** CSV экспорт (мұғалім жүктеуі үшін). */
export function rosterCsv(rows) {
  const header = ['Аты-жөні', 'XP', 'Квиз саны', 'Үздік ұпай', 'Streak', 'Апталық XP', 'Соңғы белсенділік'];
  const escape = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const lines = [header.map(escape).join(',')];
  for (const row of rows) {
    lines.push([
      row.name, row.xp, row.runs, row.best, row.streak, row.weeklyXp, row.lastActiveDate || ''
    ].map(escape).join(','));
  }
  // BOM: Excel қазақша әріптерді дұрыс ашады.
  return '\uFEFF' + lines.join('\r\n');
}

/** Сыныптағы әлсіз тақырыптарды жинақтайды. */
export function classWeakTopics(rows) {
  const counts = new Map();
  for (const row of rows) {
    for (const topic of row.weakTopics || []) counts.set(topic, (counts.get(topic) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count);
}

/** Мұғалімнің барлық сыныптары. */
export function teacherClasses(userDb, teacherId) {
  return Object.values(userDb.classes || {})
    .filter(item => item.teacherId === teacherId && !item.archived)
    .map(item => ({
      ...item,
      memberCount: (userDb.classMembers?.[item.id] || []).length,
      assignmentCount: Object.values(userDb.assignments || {}).filter(assignment => assignment.classId === item.id).length
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

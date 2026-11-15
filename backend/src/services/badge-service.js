// ============================================================================
//  Фаза 4: жетістік белгілері (badges) — беру логикасы.
//
//  Ереже түрлері (badges.json ішінде):
//    runs            — орындалған ойын саны
//    best            — ең үздік квиз ұпайы
//    streak          — қатарынан күндер
//    savedWords      — сақталған сөз саны
//    personVisited   — белгілі тұлға беті қаралды
//    caseCount       — дау кейсі орындалды
//    xp              — жалпы XP
//    weekly          — апталық тапсырма
//    reviewGraduated — меңгерілген қайталау саны
//    diagnostic      — диагностика тапсырылды
//    duelWins        — дуэль жеңістері
//    contest         — жарысқа қатысу
// ============================================================================

/** Берілген белгілерді жинақтайды (user.badges массиві). */
export function ensureBadges(user) {
  user.badges ||= [];
  return user.badges;
}

/** Ереженің орындалуын тексереді. */
export function badgeMet(rule, context) {
  if (!rule || typeof rule !== 'object') return false;
  const { type } = rule;
  const min = Number(rule.min) || 1;
  switch (type) {
    case 'runs': return (Number(context.runs) || 0) >= min;
    case 'best': return (Number(context.best) || 0) >= min;
    case 'streak': return (Number(context.streak) || 0) >= min;
    case 'savedWords': return (Number(context.savedWords) || 0) >= min;
    case 'xp': return (Number(context.xp) || 0) >= min;
    case 'caseCount': return (Number(context.caseCount) || 0) >= min;
    case 'weekly': return (Number(context.weeklyCount) || 0) >= min;
    case 'reviewGraduated': return (Number(context.reviewGraduated) || 0) >= min;
    case 'diagnostic': return context.diagnosticTaken === true;
    case 'duelWins': return (Number(context.duelWins) || 0) >= min;
    case 'contest': return (Number(context.contestCount) || 0) >= min;
    case 'personVisited': return Array.isArray(context.visitedPeople) && context.visitedPeople.includes(String(rule.slug || ''));
    default: return false;
  }
}

/**
 * Контекст құрады: прогресс, оқу күйі, қосымша деректер.
 */
export function buildBadgeContext(user, extra = {}) {
  const progress = user.progress || {};
  const completed = Array.isArray(progress.completed) ? progress.completed : [];
  const learning = user.learning || {};
  const review = learning.review || {};
  const graduated = Object.values(review).filter(item => Number(item.step) >= 4).length;
  return {
    runs: Number(progress.runs) || 0,
    best: Number(progress.best) || 0,
    streak: Number(progress.streak) || 0,
    xp: Number(progress.xp) || 0,
    savedWords: Array.isArray(user.prefs?.savedWords) ? user.prefs.savedWords.length : 0,
    caseCount: completed.filter(item => item.kind === 'case').length,
    weeklyCount: completed.filter(item => item.kind === 'weekly').length,
    reviewGraduated: graduated,
    diagnosticTaken: Boolean(learning.diagnostic),
    duelWins: Number(user.duelWins) || 0,
    contestCount: Number(user.contestCount) || 0,
    visitedPeople: Array.isArray(user.visitedPeople) ? user.visitedPeople : [],
    ...extra
  };
}

/**
 * Жаңа берілетін белгілерді есептейді және user.badges-ке қосады.
 * @returns {Array<{id, title, icon, description, awardedAt}>} жаңа берілген белгілер
 */
export function awardBadges(user, catalog, extra = {}, now = new Date()) {
  const earned = ensureBadges(user);
  const earnedIds = new Set(earned.map(item => item.id));
  const context = buildBadgeContext(user, extra);
  const awarded = [];
  for (const badge of Array.isArray(catalog) ? catalog : []) {
    if (!badge || !badge.id || earnedIds.has(badge.id)) continue;
    if (!badgeMet(badge.rule, context)) continue;
    const record = {
      id: badge.id,
      title: badge.title,
      icon: badge.icon || '🏅',
      description: badge.description || '',
      awardedAt: now.toISOString()
    };
    earned.push(record);
    earnedIds.add(badge.id);
    awarded.push(record);
  }
  // Соңғы берілгендер алдында тұрсын.
  user.badges = earned.slice(-100).sort((a, b) => new Date(b.awardedAt) - new Date(a.awardedAt));
  return awarded;
}

/** Барлық белгілердің күйін қайтарады (прогресс беті үшін). */
export function badgeStatus(user, catalog) {
  const earned = ensureBadges(user);
  const earnedMap = new Map(earned.map(item => [item.id, item]));
  const context = buildBadgeContext(user);
  return catalog.map(badge => ({
    ...badge,
    earned: earnedMap.has(badge.id),
    awardedAt: earnedMap.get(badge.id)?.awardedAt || null,
    progress: badgeMet(badge.rule, context) ? 100 : null
  }));
}

// ── Апталық лига (сынып немесе мектеп коды бойынша) ──────────────────────

/**
 * Апталық рейтингті құрады.
 * @param {Array<{sub, name, weeklyXp, streak, xp}>} members
 */
export function weeklyLeague(members, week, { selfSub = null, limit = 20 } = {}) {
  const ranked = (Array.isArray(members) ? members : [])
    .map(member => ({
      sub: member.sub,
      name: member.name || 'Оқушы',
      weeklyXp: Math.max(0, Number(member.weeklyXp) || 0),
      xp: Math.max(0, Number(member.xp) || 0),
      streak: Math.max(0, Number(member.streak) || 0),
      me: selfSub ? member.sub === selfSub : false
    }))
    .sort((a, b) => b.weeklyXp - a.weeklyXp || b.xp - a.xp)
    .slice(0, limit)
    .map((member, index) => ({ ...member, rank: index + 1 }));
  return { week, members: ranked, me: ranked.findIndex(member => member.me) };
}

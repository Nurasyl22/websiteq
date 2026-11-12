(() => {
  let lastRecordError = '';
  const localDay = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const rankFor = xp => {
    const names = [{ name: 'Шәкірт', icon: '🌱' }, { name: 'Ізденуші', icon: '📘' }, { name: 'Білгір', icon: '💡' }, { name: 'Би', icon: '⚖️' }, { name: 'Шешен', icon: '🏆' }];
    const ranks = [{ ...names[0], level: 1, min: 0 }];
    for (let level = 2; level < 1000; level++) {
      const previous = ranks[level - 2];
      const required = level === 2 ? 50 : level === 3 ? 120 : 120 + (level - 3) * 100;
      ranks.push({ ...names[Math.min(level - 1, 4)], level, min: previous.min + required });
    }
    const currentIndex = ranks.reduce((found, rank, index) => xp >= rank.min ? index : found, 0);
    const current = ranks[currentIndex];
    const next = ranks[currentIndex + 1] || null;
    return {
      ...current,
      name: current.level > 5 ? `${current.name} · ${current.level}-деңгей` : current.name,
      next,
      progress: next ? Math.min(100, Math.round((xp - current.min) / (next.min - current.min) * 100)) : 100,
      remaining: next ? Math.max(0, next.min - xp) : 0
    };
  };
  const load = async () => {
    const response = await fetch('/api/auth/progress', { credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'Үлгерімді жүктеу мүмкін болмады.');
    return result.progress;
  };
  const record = async (kind, title, score = 0, eventId, answers) => {
    lastRecordError = '';
    try {
      const id = eventId || `${kind}:${crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
      const response = await fetch('/api/auth/progress', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, title, score, eventId: id, answers })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastRecordError = result.message || 'Сервер нәтижені қабылдамады.';
        return null;
      }
      if (result.saved || result.duplicate) {
        try {
          let done = {};
          try {
            const saved = JSON.parse(localStorage.getItem('done') || '{}');
            if (saved && typeof saved === 'object' && !Array.isArray(saved)) done = saved;
          } catch {}
          const savedToday = today();
          const keepDate = new Date(`${savedToday}T00:00:00.000Z`);
          keepDate.setUTCDate(keepDate.getUTCDate() - 90);
          const keepSince = keepDate.toISOString().slice(0, 10);
          for (const [savedId, savedDate] of Object.entries(done)) {
            if (!savedId.startsWith('task_') && /^\d{4}-\d{2}-\d{2}$/.test(savedDate) && savedDate < keepSince) delete done[savedId];
          }
          done[id] ||= savedToday;
          localStorage.setItem('done', JSON.stringify(done));
        } catch {
          // Server progress is authoritative; local caching must not hide a saved result.
        }
      }
      result.progress.duplicate = Boolean(result.duplicate);
      window.dispatchEvent(new CustomEvent('sheshen:progress-updated', { detail: result.progress }));
      return result.progress;
    } catch (error) {
      lastRecordError = error?.message || 'Нәтижені сақтау кезінде байланыс қатесі шықты.';
      return null;
    }
  };
  const ranksThrough = level => {
    const names = [{ name: 'Шәкірт', icon: '🌱' }, { name: 'Ізденуші', icon: '📘' }, { name: 'Білгір', icon: '💡' }, { name: 'Би', icon: '⚖️' }, { name: 'Шешен', icon: '🏆' }];
    const ranks = [{ ...names[0], level: 1, min: 0, required: 0 }];
    for (let nextLevel = 2; nextLevel <= level; nextLevel++) {
      const required = nextLevel === 2 ? 50 : nextLevel === 3 ? 120 : 120 + (nextLevel - 3) * 100;
      const previous = ranks[nextLevel - 2];
      ranks.push({ ...names[Math.min(nextLevel - 1, 4)], level: nextLevel, min: previous.min + required, required });
    }
    return ranks;
  };
  window.sheshenProgress = { today: localDay, rankFor, ranksThrough, load, record, get lastRecordError() { return lastRecordError; } };
})();

(() => {
  const list = document.querySelector('#completedList');
  if (!list) return;
  const iconFor = kind => ({ daily: '🌞', quiz: '🎯', mini: '🧩', case: '⚖️' }[kind] || '✅');
  const formatDate = value => {
    const date = new Date(`${value}T12:00:00`);
    return new Intl.DateTimeFormat('kk-KZ', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  };
  const showError = text => {
    list.innerHTML = '';
    const error = document.createElement('p');
    error.className = 'progress-empty';
    error.textContent = text;
    list.append(error);
  };
  const dialog = document.querySelector('#completedDialog');
  document.querySelector('#openCompleted')?.addEventListener('click', () => dialog?.showModal());
  document.querySelector('#closeCompleted')?.addEventListener('click', () => dialog?.close());
  dialog?.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  const rankDialog = document.querySelector('#rankDialog');
  document.querySelector('#closeRanks')?.addEventListener('click', () => rankDialog?.close());
  rankDialog?.addEventListener('click', event => {
    if (event.target === rankDialog) rankDialog.close();
  });
  const openRanks = () => {
    rankDialog?.showModal();
  };
  const rankTrigger = document.querySelector('#openRanks');
  rankTrigger?.addEventListener('click', openRanks);
  rankTrigger?.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openRanks();
    }
  });
  window.sheshenProgress.load().then(progress => {
    const xp = progress.xp || 0;
    const rank = window.sheshenProgress.rankFor(xp);
    document.querySelector('#rankIcon').textContent = rank.icon;
    document.querySelector('#rankName').textContent = rank.name;
    document.querySelector('#totalXp').textContent = xp;
    const today = window.sheshenProgress.today();
    document.querySelector('#dailyXpCount').textContent = `Бүгін: ${progress.dailyXpDate === today ? (progress.dailyXp || 0) : 0} / 150 XP`;
    document.querySelector('#rankLevelLabel').textContent = `${rank.level}-деңгей`;
    document.querySelector('#rankPercent').textContent = `${rank.progress}%`;
    document.querySelector('#rankProgress').style.width = `${rank.progress}%`;
    document.querySelector('.rank-track').setAttribute('aria-valuenow', String(rank.progress));
    document.querySelector('#rankNextText').textContent = rank.next
      ? `Келесі дәреже — ${rank.next.name}. Тағы ${rank.remaining} ұпай жина.`
      : 'Ең жоғарғы дәрежеге жеттің. Жарайсың!';
    document.querySelector('#streakCount').textContent = progress.streak || 0;
    const completedCount = (progress.completed || []).length;
    document.querySelector('#completedCount').textContent = completedCount;
    document.querySelector('#historyCount').textContent = completedCount;
    document.querySelector('#dialogHistoryCount').textContent = completedCount;
    document.querySelector('#gameCount').textContent = progress.runs || 0;
    document.querySelector('#bestScore').textContent = progress.best || 0;
    document.querySelector('#rankModalCurrent').textContent = `${rank.icon} ${rank.name}`;
    document.querySelector('#rankModalXp').textContent = xp;
    const rankList = document.querySelector('#rankList');
    const rankRows = window.sheshenProgress.ranksThrough(Math.max(6, rank.level + 2));
    rankList.replaceChildren();
    rankRows.forEach((item, index) => {
      const card = document.createElement('article');
      const isCurrent = item.level === rank.level;
      const isUnlocked = xp >= item.min;
      card.className = `rank-row${isCurrent ? ' is-current' : ''}${isUnlocked ? ' is-unlocked' : ''}`;
      const badge = document.createElement('span');
      badge.className = 'rank-row-icon';
      badge.textContent = item.icon;
      const info = document.createElement('div');
      info.className = 'rank-row-info';
      const name = document.createElement('strong');
      name.textContent = item.level > 5 ? `${item.name} · ${item.level}-деңгей` : item.name;
      const summary = document.createElement('small');
      summary.textContent = item.level === 1 ? 'Бастапқы дәреже' : `Алдыңғы деңгейден тағы ${item.required} XP`;
      info.append(name, summary);
      const target = document.createElement('div');
      target.className = 'rank-row-target';
      const targetXp = document.createElement('b');
      targetXp.textContent = `${item.min} XP`;
      const targetCaption = document.createElement('small');
      targetCaption.textContent = item.level === 1 ? 'бастау' : isUnlocked ? 'ашылды' : `тағы ${item.min - xp} XP`;
      target.append(targetXp, targetCaption);
      card.append(badge, info, target);
      if (isCurrent) {
        const progress = document.createElement('span');
        progress.className = 'rank-row-progress';
        progress.style.width = `${rank.progress}%`;
        card.append(progress);
      }
      rankList.append(card);
    });
    document.querySelector('#streakCaption').textContent = progress.streak
      ? 'Күн сайын жалғастыр — қатарынан оқу үзілмесін!'
      : 'Бүгін бір тапсырма орында';

    list.innerHTML = '';
    if (!progress.completed?.length) {
      const empty = document.createElement('div');
      empty.className = 'progress-empty';
      empty.innerHTML = '<span aria-hidden="true">📚</span><strong>Әзірге тапсырма жоқ</strong><p>Күн тапсырмасын орында немесе ойын ойна — нәтижең осында сақталады.</p><a class="btn" href="oyin.html">Ойын бастау →</a>';
      list.append(empty);
      return;
    }
    progress.completed.slice(0, 5).forEach(item => {
      const row = document.createElement('article');
      row.className = 'completed-item';
      const icon = document.createElement('span');
      icon.className = 'completed-icon';
      icon.textContent = iconFor(item.kind);
      const body = document.createElement('div');
      body.className = 'completed-body';
      const title = document.createElement('strong');
      title.textContent = item.title;
      const meta = document.createElement('small');
      meta.textContent = `${formatDate(item.date)} · ${item.score} ұпай`;
      body.append(title, meta);
      const earned = document.createElement('span');
      earned.className = 'completed-xp';
      earned.textContent = `+${item.xp} ұпай`;
      row.append(icon, body, earned);
      list.append(row);
    });
  }).catch(error => showError(error.message || 'Үлгерімді жүктеу мүмкін болмады. Бетті жаңартып көр.'));
})();

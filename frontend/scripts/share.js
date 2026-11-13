/* Квиз нәтижесін бөлісу терезесі */
(() => {
  let dialog = null;

  const ensure = () => {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'share-dialog';
    dialog.innerHTML = [
      '<div class="share-head"><div><span class="dashboard-kicker">Нәтиже</span><h2>Нәтижені бөлісу</h2></div><button type="button" class="share-close" aria-label="Жабу">×</button></div>',
      '<p class="share-text" id="shareText"></p>',
      '<div class="share-links">',
      '<a class="share-link" id="shareWa" target="_blank" rel="noopener"><span aria-hidden="true">💬</span> WhatsApp</a>',
      '<a class="share-link" id="shareTg" target="_blank" rel="noopener"><span aria-hidden="true">✈️</span> Telegram</a>',
      '<button class="share-link" type="button" id="shareCopy"><span aria-hidden="true">🔗</span> Сілтемені көшіру</button>',
      '</div>',
      '<p class="share-note" id="shareNote" role="status"></p>'
    ].join('');
    document.body.append(dialog);
    dialog.querySelector('.share-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    return dialog;
  };

  window.SheshenShare = {
    open({ title, text, url }) {
      const dlg = ensure();
      const shareUrl = url || location.origin + '/oyin.html';
      const message = text || '';
      dlg.querySelector('#shareText').textContent = message;
      dlg.querySelector('#shareWa').href = 'https://wa.me/?text=' + encodeURIComponent(message + ' ' + shareUrl);
      dlg.querySelector('#shareTg').href = 'https://t.me/share/url?url=' + encodeURIComponent(shareUrl) + '&text=' + encodeURIComponent(message);
      const note = dlg.querySelector('#shareNote');
      note.textContent = '';
      dlg.querySelector('#shareCopy').onclick = async () => {
        try {
          await navigator.clipboard.writeText(message + '\n' + shareUrl);
          note.textContent = 'Сілтеме көшірілді.';
        } catch {
          note.textContent = 'Көшіру мүмкін болмады. Сілтемені өзіңіз таңдап көшіріңіз: ' + shareUrl;
        }
      };
      if (!dlg.open) dlg.showModal();
    }
  };
})();

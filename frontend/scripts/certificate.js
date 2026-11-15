/* «Шешен» сертификаты: canvas-та сурет ретінде жасалып, жүктеледі. */
(() => {
  const W = 1240;
  const H = 877;
  let dialog = null;
  let canvas = null;
  let fileName = 'sheshen-sertifikat.png';

  const GOLD = '#b8892a';
  const GOLD_LIGHT = '#e0b552';
  const NAVY = '#15233f';
  const CREAM = '#f7f3e8';
  const SERIF = '"Noto Serif", Georgia, serif';
  const SANS = '"Noto Sans", system-ui, sans-serif';

  function ornament(ctx, x, y, size, rotate = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotate);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const angle = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * size * 0.55, Math.sin(angle) * size * 0.55);
      ctx.lineTo(Math.cos(angle) * size * 1.25, Math.sin(angle) * size * 1.25);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(data) {
    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, W, H);

    const shade = ctx.createRadialGradient(W / 2, H * 0.35, 80, W / 2, H * 0.5, H * 0.95);
    shade.addColorStop(0, 'rgba(255,253,246,0.95)');
    shade.addColorStop(1, 'rgba(236,217,164,0.45)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, W - 52, H - 52);
    ctx.strokeStyle = 'rgba(184,137,42,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(40, 40, W - 80, H - 80);

    ornament(ctx, 66, 66, 14, Math.PI / 4);
    ornament(ctx, W - 66, 66, 14, -Math.PI / 4);
    ornament(ctx, 66, H - 66, 14, -Math.PI / 4);
    ornament(ctx, W - 66, H - 66, 14, Math.PI / 4);

    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = `700 18px ${SANS}`;
    ctx.letterSpacing = '6px';
    ctx.fillText('ҚАЗАҚСТАН · ШЕШЕНДІК СӨЗ', W / 2, 124);
    ctx.letterSpacing = '0px';

    ctx.fillStyle = NAVY;
    ctx.font = `700 76px ${SERIF}`;
    ctx.fillText('СЕРТИФИКАТ', W / 2, 226);

    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 190, 258);
    ctx.lineTo(W / 2 - 26, 258);
    ctx.moveTo(W / 2 + 26, 258);
    ctx.lineTo(W / 2 + 190, 258);
    ctx.stroke();
    ctx.save();
    ctx.translate(W / 2, 258);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = GOLD;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();

    ctx.fillStyle = '#5c6a82';
    ctx.font = `400 20px ${SANS}`;
    ctx.fillText('Осы сертификат', W / 2, 322);

    const name = (data.name || 'Оқушы').trim();
    let nameSize = 64;
    ctx.font = `700 ${nameSize}px ${SERIF}`;
    while (ctx.measureText(name).width > W - 260 && nameSize > 30) {
      nameSize -= 2;
      ctx.font = `700 ${nameSize}px ${SERIF}`;
    }
    ctx.fillStyle = NAVY;
    ctx.fillText(name, W / 2, 404);

    ctx.strokeStyle = 'rgba(184,137,42,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 240, 432);
    ctx.lineTo(W / 2 + 240, 432);
    ctx.stroke();

    ctx.fillStyle = '#3c4a63';
    ctx.font = `400 26px ${SANS}`;
    ctx.fillText('«Шешен сөз» платформасында шешендік квизді', W / 2, 492);
    ctx.font = `700 30px ${SANS}`;
    ctx.fillStyle = NAVY;
    ctx.fillText(`10 / 10 дұрыс жауаппен аяқтап, «${data.rank || 'Шешен'}» дәрежесіне ие болды`, W / 2, 540);

    ctx.fillStyle = GOLD;
    ctx.font = `700 22px ${SANS}`;
    ctx.fillText('★  ★  ★', W / 2, 596);

    ctx.fillStyle = '#5c6a82';
    ctx.font = `400 18px ${SANS}`;
    ctx.fillText('Білім — қазына, сөз — өнер', W / 2, 648);

    ctx.strokeStyle = 'rgba(21,35,63,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(150, 748);
    ctx.lineTo(430, 748);
    ctx.moveTo(W - 430, 748);
    ctx.lineTo(W - 150, 748);
    ctx.stroke();
    ctx.fillStyle = '#5c6a82';
    ctx.font = `400 15px ${SANS}`;
    ctx.fillText('Күні', 290, 776);
    ctx.fillText('Шешен сөз платформасы', W - 290, 776);
    ctx.fillStyle = NAVY;
    ctx.font = `600 19px ${SANS}`;
    ctx.fillText(data.date || '', 290, 738);
    ctx.fillText('zhaik.xyz', W - 290, 738);

    fileName = 'sheshen-sertifikat-' + (data.name || 'okushy').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() + '.png';
  }

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'cert-dialog';
    dialog.innerHTML = [
      '<div class="cert-head"><div><span class="dashboard-kicker">Шешен дәрежесі</span><h2>Сіздің сертификатыңыз</h2></div><button type="button" class="cert-close" aria-label="Жабу">×</button></div>',
      '<div class="cert-preview" id="certPreview"></div>',
      '<div class="certificate-qr" id="certificateQr">',
      '<canvas id="certificateQrCanvas" aria-label="Сертификатты тексеру QR коды" role="img"></canvas>',
      '<span class="certificate-code" id="certificateCode">—</span>',
      '<a class="text-link" id="certificateVerifyLink" href="#" target="_blank" rel="noopener">Тексеру бетін ашу →</a>',
      '</div>',
      '<p class="cert-qr-note">QR кодты телефоныңызбен сканерлеп, сертификаттың түпнұсқалығын тексере аласыз.</p>',
      '<div class="cert-actions">',
      '<button type="button" class="btn" id="certDownload">Суретті жүктеу</button>',
      '<button type="button" class="btn o" id="certShare">Бөлісу</button>',
      '</div>'
    ].join('');
    document.body.append(dialog);
    dialog.querySelector('.cert-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    return dialog;
  }

  // Сертификатты серверде тіркеп, тексеру кодын алады (QR үшін).
  let registeredCertificate = null;
  async function registerCertificate(data) {
    if (registeredCertificate) return registeredCertificate;
    try {
      const response = await fetch('/api/auth/certificate', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rank: data?.rank || '', kind: 'quiz-perfect' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return null;
      registeredCertificate = result;
      return result;
    } catch { return null; }
  }

  window.SheshenCertificate = {
    async open(data) {
      if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch { /* ignore */ } }
      draw(data);
      const dlg = ensureDialog();
      const preview = dlg.querySelector('#certPreview');
      preview.replaceChildren(canvas);
      canvas.className = 'cert-canvas';
      dlg.querySelector('#certDownload').onclick = () => {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = canvas.toDataURL('image/png');
        link.click();
      };
      // QR код: сертификатты тексеру сілтемесі (сыртқы кітапханасыз энкодер).
      registerCertificate(data)
        .then(result => {
          if (!result || !result.id) return;
          const qrCanvas = dlg.querySelector('#certificateQrCanvas');
          const codeEl = dlg.querySelector('#certificateCode');
          const linkEl = dlg.querySelector('#certificateVerifyLink');
          const url = `${location.origin}/verify/${result.id}`;
          if (codeEl) codeEl.textContent = result.id;
          if (linkEl) linkEl.href = `/verify/${result.id}`;
          if (qrCanvas && window.SheshenQR) window.SheshenQR.draw(qrCanvas, url, 200);
        })
        .catch(() => { /* QR жасалмаса да сертификат жұмыс істейді */ });
      dlg.querySelector('#certShare').onclick = () => {
        const text = 'Мен «Шешен сөз» платформасында шешендік квизді 10/10 орындап, сертификат алдым!';
        if (navigator.share) {
          navigator.share({ title: 'Шешен сөз — сертификат', text, url: location.origin }).catch(() => {});
        } else if (window.SheshenShare) {
          window.SheshenShare.open({ text, url: location.origin });
        }
      };
      if (!dlg.open) dlg.showModal();
    }
  };
})();

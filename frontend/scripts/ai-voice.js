/* Фаза 6.2: дауыспен практика (Web Speech API).
   Оқушы дауыстап сөйлейді → транскрипт → AI бағалайды.
   Браузер қолдамаса — түсінікті хабарлама және мәтінмен енгізу жолы қалады. */
(() => {
  const mic = document.getElementById('aiMic');
  if (!mic) return;
  const status = document.getElementById('aiMicStatus');
  const input = document.getElementById('prompt');
  const send = document.getElementById('send');

  const setStatus = (text, isError = false) => {
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  };

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    mic.disabled = true;
    mic.setAttribute('aria-disabled', 'true');
    setStatus('Бұл браузерде дауыспен тану қолжетімсіз. Сөзіңізді мәтінмен жазыңыз — AI оны дәл сондай бағалайды.', true);
    return;
  }

  let recognition = null;
  let listening = false;
  let baseText = '';

  const stop = () => {
    listening = false;
    mic.setAttribute('aria-pressed', 'false');
    mic.classList.remove('is-listening');
    if (recognition) {
      try { recognition.stop(); } catch { /* тоқтап қалған */ }
      recognition = null;
    }
  };

  const start = () => {
    // Микрофон рұқсатын тексеру (бар болса).
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('Микрофонға рұқсат алу мүмкін емес. Мәтінмен жазуды қолданыңыз.', true);
      return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = 'kk-KZ';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    baseText = input.value ? input.value.trim() + ' ' : '';

    recognition.onstart = () => {
      listening = true;
      mic.setAttribute('aria-pressed', 'true');
      mic.classList.add('is-listening');
      setStatus('Тыңдап тұрмын… Аяқтаған соң тоқтаңыз немесе күте тұрыңыз.');
    };
    recognition.onresult = event => {
      let transcript = '';
      for (let index = event.resultIndex; index < event.results.length; index++) {
        transcript += event.results[index][0].transcript;
      }
      input.value = (baseText + transcript).slice(0, 5000);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    recognition.onerror = event => {
      const messages = {
        'not-allowed': 'Микрофонға рұқсат берілмеді. Браузер баптауынан рұқсат беріп, қайталап көріңіз.',
        'no-speech': 'Сөз естілмеді. Микрофонға жақынырақ сөйлеп көріңіз.',
        'audio-capture': 'Микрофон табылмады. Құрылғыны тексеріңіз.',
        'network': 'Желі қатесі. Интернетті тексеріңіз.',
        'aborted': ''
      };
      const message = messages[event.error] ?? 'Дауысты тану кезінде қате болды. Қайталап көріңіз.';
      setStatus(message, Boolean(message));
      stop();
    };
    recognition.onend = () => {
      if (!listening) return;
      stop();
      const text = input.value.trim();
      if (text.length < 10) {
        setStatus('Транскрипт тым қысқа. Қайта сөйлеп көріңіз немесе мәтінмен толықтырыңыз.', true);
        return;
      }
      setStatus(`Транскрипт дайын (${text.split(/\s+/).length} сөз). Тексеріп, жіберіңіз.`);
      input.focus();
    };

    try { recognition.start(); }
    catch {
      setStatus('Дауысты бастау мүмкін болмады. Қайталап көріңіз.', true);
      stop();
    }
  };

  mic.addEventListener('click', () => {
    if (listening) { stop(); setStatus('Тоқтатылды.'); return; }
    setStatus('Микрофон рұқсаты сұралып жатыр…');
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(stream => { stream.getTracks().forEach(track => track.stop()); start(); })
      .catch(() => setStatus('Микрофонға рұқсат берілмеді. Браузер баптауынан рұқсат беріңіз.', true));
  });

  // Ескерту: бұл эндпоинт /api/ai/chat арқылы 'coach' тапсырмасымен жұмсалады.
  if (send) send.setAttribute('aria-describedby', 'aiMicStatus');
})();

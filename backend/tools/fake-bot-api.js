// ============================================================================
//  Жергілікті Bot API эмуляторы — тесттер мен қолмен тексеру үшін.
//
//  Telegram-ға ЕШҚАНДАЙ сұрау жібермейді: bot API-дың `/bot<token>/<method>`
//  пішімін қайталайды да, шақыруларды жадыда жинайды. Бұл арқылы толық
//  сквозной ағымды (update → бот → sendMessage) желісіз тексереміз.
//
//  Қолмен тексеру:  node tools/fake-bot-api.js 4081   (жеке терминалда)
//  Сосын backend/.env ішінде: TELEGRAM_API_ORIGIN=http://127.0.0.1:4081
// ============================================================================

import { createServer } from 'node:http';

/**
 * Эмуляторды іске қосады.
 * @param {{port?: number, host?: string, token?: string}} options
 */
export async function startFakeBotApi({ port = 0, host = '127.0.0.1', token = '' } = {}) {
  /** Барлық шақырулар: { method, body, at }. */
  const calls = [];
  /** Сынақ үшін «жіберілген» хабарламалар: { chatId, text, options }. */
  const messages = [];
  /** Келесі жауапты мәжбүрлеу: { method, status, body }. */
  const failures = [];
  /** Long polling кезегі: getUpdates осыдан береді. */
  const queue = [];

  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }

    const match = /^\/bot([^/]+)\/([A-Za-z]+)$/.exec(req.url || '');
    const send = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (!match) return send(404, { ok: false, description: 'Not Found' });
    const [, requestToken, method] = match;
    if (token && requestToken !== token) return send(401, { ok: false, error_code: 401, description: 'Unauthorized' });

    calls.push({ method, body, at: Date.now() });
    const forced = failures.find(item => item.method === method);
    if (forced) {
      failures.splice(failures.indexOf(forced), 1);
      return send(forced.status || 400, forced.body || { ok: false, error_code: forced.status || 400, description: 'forced failure' });
    }

    switch (method) {
      case 'getMe':
        return send(200, { ok: true, result: { id: 123456789, is_bot: true, first_name: 'Шешен сөз', username: 'sheshen_soz_bot' } });
      case 'sendMessage':
      case 'editMessageText': {
        const message = {
          message_id: messages.length + 1,
          date: Math.floor(Date.now() / 1000),
          chat: { id: body.chat_id, type: 'private' },
          text: body.text
        };
        messages.push({ chatId: body.chat_id, text: body.text, options: body, method });
        return send(200, { ok: true, result: message });
      }
      case 'answerCallbackQuery':
      case 'sendChatAction':
        return send(200, { ok: true, result: true });
      case 'setWebhook':
      case 'deleteWebhook':
        return send(200, { ok: true, result: true });
      case 'getWebhookInfo':
        return send(200, { ok: true, result: { url: '', has_custom_certificate: false, pending_update_count: 0 } });
      case 'getUpdates': {
        // Кезекте update болса — оны береді, болмаса бос қайтарады.
        const offset = Number(body.offset) || 0;
        const result = queue.filter(update => update.update_id >= offset);
        for (const update of result) queue.splice(queue.indexOf(update), 1);
        return send(200, { ok: true, result });
      }
      default:
        return send(400, { ok: false, error_code: 400, description: `Unknown method: ${method}` });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  const base = `http://${host}:${address.port}`;

  return {
    base,
    origin: base,
    port: address.port,
    calls,
    messages,
    /** Соңғы жіберілген мәтін. */
    lastText: () => (messages.length ? messages[messages.length - 1].text : ''),
    /** Барлық жіберілген мәтіндер. */
    texts: () => messages.map(item => item.text),
    callsOf: method => calls.filter(call => call.method === method),
    /** Келесі шақыруды мәжбүрлі қатемен қайтарады. */
    failNext: (method, status = 400, body = null) => failures.push({ method, status, body }),
    /** Long polling үшін кіріс update қосады (дәл Telegram сияқты). */
    pushUpdate: update => { queue.push(update); return update; },
    /** Кезектегі update саны. */
    queued: () => queue.length,
    reset: () => { calls.length = 0; messages.length = 0; failures.length = 0; queue.length = 0; },
    stop: () => new Promise(resolve => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    })
  };
}

// Тікелей іске қосылса — тексеру сервері ретінде жұмыс істейді.
if (process.argv[1] && process.argv[1].endsWith('fake-bot-api.js')) {
  const port = Number(process.argv[2] || 4081);
  const api = await startFakeBotApi({ port });
  console.log(`🤖 Жалған Bot API: ${api.base}`);
  console.log('   backend/.env ішіне қосыңыз: TELEGRAM_API_ORIGIN=' + api.base);
  console.log('   Telegram-ға ештеңе жіберілмейді. Тоқтату: Ctrl+C');
}

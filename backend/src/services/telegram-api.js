// ============================================================================
//  Telegram Bot API — жұқа клиент.
//
//  Бұл модуль ТЕК HTTP қатынасымен айналысады: жауап пішімін тексереді,
//  уақыт шегін қояды, қайталауға болатын қателерді анықтайды. Іскерлік
//  логика `telegram-service.js` ішінде — осылай оны желісіз тесттеуге болады.
//
//  Токен ЕШҚАШАН логқа жазылмайды: қате мәтінінде де ол `***` болып
//  ауыстырылады (Render логтарында құпияның ағып кетуіне жол бермейді).
// ============================================================================

export const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
// Telegram шектеулері: хабарлама мәтіні 4096 таңба, callback деректері 64 байт.
export const MAX_MESSAGE_TEXT = 4096;
export const MAX_CALLBACK_DATA = 64;

/** Токенді жасырады (логтар мен қате мәтіндері үшін). */
export function redactToken(value) {
  return String(value || '').replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '<telegram-token>');
}

/** Bot токенінің пішінін тексереді: `<bot_id>:<32+ таңба>`. */
export function isValidBotToken(token) {
  return /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(String(token || '').trim());
}

/** HTML parse_mode үшін мәтінді қауіпсіз етеді. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
}

/** Ұзын мәтінді Telegram шегіне бөледі (сөз ортасынан қимай). */
export function chunkText(text, limit = MAX_MESSAGE_TEXT) {
  const source = String(text ?? '');
  if (source.length <= limit) return [source];
  const chunks = [];
  let rest = source;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\s+/, '');
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/**
 * Bot API клиентін жасайды.
 * @param {{token: string, fetchImpl?: Function, origin?: string, timeoutMs?: number}} config
 */
export function createTelegramApi({ token, fetchImpl = fetch, origin = TELEGRAM_API_ORIGIN, timeoutMs = 12000 } = {}) {
  const normalized = String(token || '').trim();
  const baseOrigin = String(origin || TELEGRAM_API_ORIGIN).replace(/\/+$/, '');
  const call = async (method, payload = {}, { timeout = timeoutMs } = {}) => {
    if (!normalized) return { ok: false, error: 'not_configured', description: 'Bot токені орнатылмаған.' };
    const url = `${baseOrigin}/bot${normalized}/${method}`;
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeout)
      });
    } catch (error) {
      // Желі/уақыт қатесі — қайталауға болады.
      return { ok: false, error: 'network', retryable: true, description: redactToken(error?.message || 'желі қатесі') };
    }
    const data = await response.json().catch(() => null);
    if (!data) return { ok: false, error: 'bad_response', retryable: true, description: 'Telegram жауабы JSON емес.' };
    if (data.ok === true) return { ok: true, result: data.result };
    const description = redactToken(data.description || 'Telegram қатесі');
    // 429: сұрау шегі — retry_after-пен бірге қайтарамыз.
    return {
      ok: false,
      error: data.error_code === 429 ? 'rate_limited' : (data.error_code || 'api_error'),
      errorCode: data.error_code || null,
      retryable: data.error_code === 429 || Number(data.error_code) >= 500,
      retryAfter: Number(data.parameters?.retry_after) || null,
      description
    };
  };

  return {
    tokenConfigured: Boolean(normalized),
    call,
    getMe: () => call('getMe'),
    sendMessage: (chatId, text, options = {}) => call('sendMessage', {
      chat_id: chatId,
      text: String(text).slice(0, MAX_MESSAGE_TEXT),
      parse_mode: options.parseMode === false ? undefined : 'HTML',
      disable_web_page_preview: options.preview !== true,
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
      ...(options.replyTo ? { reply_to_message_id: options.replyTo } : {})
    }),
    editMessageText: (chatId, messageId, text, options = {}) => call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: String(text).slice(0, MAX_MESSAGE_TEXT),
      parse_mode: options.parseMode === false ? undefined : 'HTML',
      disable_web_page_preview: true,
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {})
    }),
    answerCallbackQuery: (callbackQueryId, text = '') => call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...(text ? { text: String(text).slice(0, 200) } : {})
    }),
    sendChatAction: (chatId, action = 'typing') => call('sendChatAction', { chat_id: chatId, action }),
    setWebhook: (url, secretToken) => call('setWebhook', {
      url,
      ...(secretToken ? { secret_token: secretToken } : {}),
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false
    }, { timeout: 20000 }),
    deleteWebhook: () => call('deleteWebhook', { drop_pending_updates: false }),
    getWebhookInfo: () => call('getWebhookInfo'),
    // Long polling: уақыт шегі сұрау ұзақтығынан үлкен болуы керек.
    getUpdates: (offset, { timeout = 25 } = {}) => call('getUpdates', {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query']
    }, { timeout: (timeout + 10) * 1000 })
  };
}

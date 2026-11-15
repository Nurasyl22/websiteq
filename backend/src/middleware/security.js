// Қауіпсіздік тақырыптары (CSP, HSTS, COOP/CORP) және CSRF Origin тексерісі.

// script-src-те 'unsafe-inline' ЖОҚ: барлық inline скрипт scripts/auth-guard.js-ке
// шығарылған, тұлға беттерінің кіру қорғанысы алынды, dialog жабуы data-атрибутқа көшті.
// style-src-те 'unsafe-inline' әзірше қалады: script.js прогресс жолағын
// innerHTML ішінде style="width:…" арқылы салады (жеке тапсырма).
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://accounts.google.com",
  "frame-src https://accounts.google.com https://www.youtube-nocookie.com",
  "media-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
];

export const CSP = CSP_DIRECTIVES.join('; ');

/**
 * Қауіпсіздік тақырыптарын құрады.
 * @param {{cookieSecure:boolean}} config
 */
export function securityHeaders(config = {}) {
  return {
    'Content-Security-Policy': CSP,
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // microphone=(self): дауыспен жаттығу (Фаза 6) үшін қажет.
    'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self), display-capture=()',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Cross-Origin-Resource-Policy': 'same-origin',
    // same-origin-allow-popups: Google кіру popup-ы жабылып қалмауы үшін.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    ...(config.cookieSecure ? { 'Strict-Transport-Security': 'max-age=15552000; includeSubDomains' } : {})
  };
}

/**
 * Origin тексерісі (CSRF қосымша қабаты).
 * Origin жоқ болса (curl, серверлік клиент) — рұқсат.
 */
export function sameOrigin(req, publicOrigin = '') {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const expected = new URL(publicOrigin || `http://${req.headers.host || 'localhost'}`).origin;
    return new URL(origin).origin === expected;
  } catch { return false; }
}

/** Нақты клиент IP-і (кері прокси артында X-Forwarded-For). */
export function clientIp(req, trustProxy = true) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded.slice(0, 64);
  }
  return req.socket.remoteAddress || 'unknown';
}

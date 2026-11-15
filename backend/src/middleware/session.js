// Сессия: HMAC-SHA256 қолтаңбалы cookie.
// Пайдалы жүктеме: { sub, email, exp, v } — v = sessionVersion.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SESSION_MS, COOKIE_NAME } from '../config/constants.js';

/**
 * @param {{cookieSecret:string, sessionMs?:number, cookieName?:string}} config
 */
export function createSessionTools(config) {
  const secret = config.cookieSecret || '';
  const sessionMs = config.sessionMs || SESSION_MS;
  const cookieName = config.cookieName || COOKIE_NAME;

  const sign = payload => createHmac('sha256', secret).update(payload).digest('base64url');

  /** Cookie мәнін құрады. */
  function sessionFor(user) {
    const payload = Buffer.from(JSON.stringify({
      sub: user.sub,
      email: user.email,
      exp: Date.now() + sessionMs,
      v: user.sessionVersion || 0
    })).toString('base64url');
    return `${payload}.${sign(payload)}`;
  }

  /** Set-Cookie тақырыбын құрады. */
  function cookieOptions(value, maxAgeSeconds) {
    const base = `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
    return config.cookieSecure ? `${base}; Secure` : base;
  }

  /**
   * Сессияны cookie-дан оқиды және қолтаңбаны тексереді.
   * @param {object} req
   * @param {(sub:string)=>object|null} findUser
   */
  function getSession(req, findUser) {
    if (secret.length < 32) return null;
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
    const token = cookie?.slice(cookieName.length + 1);
    if (!token) return null;
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra) return null;
    const expected = Buffer.from(sign(payload));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    try {
      const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
      const user = findUser(session.sub);
      if (!user || session.exp < Date.now() || (session.v || 0) !== (user.sessionVersion || 0)) return null;
      return user;
    } catch { return null; }
  }

  return { sign, sessionFor, cookieOptions, getSession, cookieName, sessionMs };
}

// Барлық POST/PUT/DELETE/PATCH сұрауларын тексеретін бірыңғай қате класы мен
// кішкентай валидатор жиынтығы. Мақсаты: әр endpoint-те қайталанатын
// «typeof … === 'string'» тексерістерін бір жерге жинау және қателерді
// бірыңғай JSON пішімінде қайтару: { message, code, field }.

export class HttpError extends Error {
  constructor(status, message, { code = null, field = null, details = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

export const badRequest = (message, options) => new HttpError(400, message, options);

export function fail(status, message, options) { return new HttpError(status, message, options); }

const controlChars = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * Мәтінді қабылдап, қалыпқа келтірілген жолды қайтарады.
 * - трим жасалады, қажет болса бос орындар біріктіріледі
 * - басқару таңбалары қабылданбайды
 * - ұзындық шегі тексеріледі
 */
export function text(value, { field, min = 0, max = 255, trim = true, collapse = false, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${field} өрісі міндетті.`, { code: 'required', field });
    return '';
  }
  if (typeof value !== 'string') throw badRequest(`${field} мәтін болуы керек.`, { code: 'type', field });
  let out = trim ? value.trim() : value;
  if (collapse) out = out.replace(/\s+/g, ' ');
  if (controlChars.test(out)) throw badRequest(`${field} өрісінде рұқсат етілмеген таңба бар.`, { code: 'chars', field });
  if (required && out.length < Math.max(1, min)) throw badRequest(`${field} кемінде ${Math.max(1, min)} таңба болуы керек.`, { code: 'min', field });
  if (out.length < min) throw badRequest(`${field} кемінде ${min} таңба болуы керек.`, { code: 'min', field });
  if (out.length > max) throw badRequest(`${field} ${max} таңбадан аспауы керек.`, { code: 'max', field });
  return out;
}

/** Бүтін сан: шекараларды да тексереді. */
export function integer(value, { field, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, required = false, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} өрісі міндетті.`, { code: 'required', field });
    return fallback;
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw badRequest(`${field} бүтін сан болуы керек.`, { code: 'type', field });
  if (number < min || number > max) throw badRequest(`${field} ${min}–${max} аралығында болуы керек.`, { code: 'range', field });
  return number;
}

/** Тізімдегі мәндердің біреуі ғана рұқсат етіледі. */
export function oneOf(value, allowed, { field, fallback = null, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} өрісі міндетті.`, { code: 'required', field });
    return fallback;
  }
  if (!allowed.includes(value)) throw badRequest(`${field} мәні жарамсыз.`, { code: 'enum', field });
  return value;
}

/** ID форматы: тек әріп, цифр, _ : - . (және өлшем шегі). */
const ID_RE = /^[A-Za-z0-9._:-]{1,100}$/;
export function id(value, { field = 'id', max = 100, required = true } = {}) {
  const raw = text(value, { field, min: 1, max, required });
  if (!raw) return '';
  if (!ID_RE.test(raw) || raw.length > max) throw badRequest(`${field} форматы жарамсыз.`, { code: 'format', field });
  return raw;
}

/** YYYY-MM-DD күні: нақты күн болуы және болашақта болмауы керек. */
export function isoDate(value, { field = 'Күн', required = false, allowFuture = false } = {}) {
  const raw = text(value, { field, min: 10, max: 10, required });
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw badRequest(`${field} YYYY-MM-DD пішімінде болуы керек.`, { code: 'format', field });
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw badRequest(`${field} нақты күн емес.`, { code: 'date', field });
  }
  if (!allowFuture && raw > new Date().toISOString().slice(0, 10)) {
    throw badRequest(`${field} болашақ күн болмауы керек.`, { code: 'future', field });
  }
  return raw;
}

/** Email: қарапайым, бірақ қатаң формат тексерісі. */
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,189}\.[A-Za-z]{2,}$/;
export function email(value, { field = 'Email', required = true } = {}) {
  const raw = text(value, { field, min: 3, max: 254, required }).toLowerCase();
  if (!raw) return '';
  if (!EMAIL_RE.test(raw)) throw badRequest(`${field} форматы жарамсыз.`, { code: 'email', field });
  return raw;
}

/** Массив: өлшем шегі + әр элементті тексеру. */
export function array(value, { field, min = 0, max = 1000, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${field} өрісі міндетті.`, { code: 'required', field });
    return null;
  }
  if (!Array.isArray(value)) throw badRequest(`${field} массив болуы керек.`, { code: 'type', field });
  if (value.length < min) throw badRequest(`${field} кемінде ${min} элемент болуы керек.`, { code: 'min', field });
  if (value.length > max) throw badRequest(`${field} ${max} элементтен аспауы керек.`, { code: 'max', field });
  return value;
}

/** Қарапайым объект (массив емес, null емес). */
export function object(value, { field, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${field} өрісі міндетті.`, { code: 'required', field });
    return null;
  }
  if (typeof value !== 'object' || Array.isArray(value)) throw badRequest(`${field} объект болуы керек.`, { code: 'type', field });
  return value;
}

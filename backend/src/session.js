import { createHmac, timingSafeEqual } from 'node:crypto';
import { SIGN_IN_ROLES } from './rules.js';

export const COOKIE = 'kandela_session';

/** Signed session: the browser can read nothing useful from it and cannot edit its role. */
export function createSessions(secret, hours) {
  const sign = (body) => createHmac('sha256', secret).update(body).digest('base64url');
  return {
    maxAge: hours * 3600_000,
    issue(role) {
      const body = Buffer.from(JSON.stringify({ role, exp: Date.now() + hours * 3600_000 })).toString('base64url');
      return `${body}.${sign(body)}`;
    },
    /** Returns the role, or null for a missing, altered or expired session. */
    read(token) {
      const [body, mac, extra] = String(token || '').split('.');
      if (!body || !mac || extra !== undefined) return null;
      const a = Buffer.from(mac), b = Buffer.from(sign(body));
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
      try {
        const { role, exp } = JSON.parse(Buffer.from(body, 'base64url').toString());
        return exp > Date.now() && SIGN_IN_ROLES.includes(role) ? role : null;
      } catch { return null; }
    },
  };
}

export function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

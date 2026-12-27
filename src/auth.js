import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 30;
const COOKIE = 'knockabout_session';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password.normalize('NFKC'), salt, 32, COST);
  return `${salt.toString('base64')}:${key.toString('base64')}`;
}

// Compared against when the email is unknown, so that both cases take the same time.
const decoy = await hashPassword(randomBytes(16).toString('hex'));

export async function checkPassword(password, stored) {
  const [salt, key] = (stored ?? decoy).split(':').map((part) => Buffer.from(part, 'base64'));
  const attempt = await derive(password.normalize('NFKC'), salt, 32, COST);
  return timingSafeEqual(attempt, key) && Boolean(stored);
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

export async function startSession(db, req, res, userId) {
  const token = randomBytes(32).toString('base64url');
  await db.all('DELETE FROM sessions WHERE expires_at < now()');
  await db.all(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha256(token), userId]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: SESSION_DAYS * 864e5 });
}

export function readSession(req) {
  const found = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  return found ? sha256(found.slice(COOKIE.length + 1)) : null;
}

export async function endSession(db, req, res) {
  const hash = readSession(req);
  if (hash) await db.all('DELETE FROM sessions WHERE token_hash = $1', [hash]);
  res.clearCookie(COOKIE, { path: '/' });
}

export const sessionUser = (db, hash) => db.one(
  'SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()', [hash]);

// Letters and digits that can't be mistaken for each other when read aloud or copied by hand.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const makeCode = (length) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

// Counts attempts per key in memory. Restarting the server clears the counts.
export function limiter(max, minutes) {
  const seen = new Map();
  const live = (key) => {
    const entry = seen.get(key);
    if (entry && entry.until > Date.now()) return entry;
    seen.delete(key);
  };
  return {
    blocked: (key) => (live(key)?.count ?? 0) >= max,
    hit(key) {
      const entry = live(key);
      if (entry) entry.count++;
      else {
        if (seen.size > 10000) for (const k of [...seen.keys()]) live(k);
        seen.set(key, { count: 1, until: Date.now() + minutes * 60000 });
      }
    },
    clear: (key) => seen.delete(key),
  };
}

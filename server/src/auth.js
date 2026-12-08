import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import db from './db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'pokemon-go-dev-secret-change-me';
// Long-lived sessions: the app signs visitors in automatically, so there is
// no re-authentication screen when the token expires.
const JWT_TTL = process.env.JWT_TTL || '365d';

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

export function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

export function signToken(user) {
  return jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: JWT_TTL });
}

export function getRoles(row) {
  try {
    return JSON.parse(row.roles || '[]');
  } catch {
    return [];
  }
}

export function isAdmin(row) {
  return getRoles(row).includes('ROLE_ADMIN');
}

export function isPlayer(row) {
  return row.playerTag !== null && row.playerTag !== undefined;
}

/** Port of User::jsonSerialize / Player::jsonSerialize / Admin::jsonSerialize. */
export function serializeUser(row) {
  if (!row) return null;
  if (isPlayer(row)) {
    return {
      id: row.id,
      email: row.email,
      playerTag: row.playerTag,
      score: row.score,
      image: row.image
    };
  }
  return { id: row.id, email: row.email };
}

export function findUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
}

export function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email) || null;
}

/** JWT authentication middleware (port of the lexik jwt firewall). */
export function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ code: 401, message: 'Invalid JWT Token' });
  }
  let payload;
  try {
    payload = jwt.verify(match[1], JWT_SECRET);
  } catch {
    return res.status(401).json({ code: 401, message: 'Invalid JWT Token' });
  }
  const user = findUserById(payload.id);
  if (!user) {
    return res.status(401).json({ code: 401, message: 'Invalid JWT Token' });
  }
  req.user = user;
  next();
}

export function adminRequired(req, res, next) {
  if (!req.user || !isAdmin(req.user)) {
    return res.status(403).json({ code: 403, message: 'Forbidden' });
  }
  next();
}

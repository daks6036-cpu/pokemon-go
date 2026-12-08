import { Router } from 'express';
import db from '../db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  findUserByEmail,
  serializeUser
} from '../auth.js';
import {
  createErrorResponse,
  createValidationErrorResponse,
  EMAIL_REGEX
} from '../utils.js';

const router = Router();

function validateCredentials(data, { requireRole }) {
  const details = [];
  const email = data.email;
  const password = data.password;
  if (email === undefined || email === null || email === '') {
    details.push({ field: 'email', message: 'This value should not be blank.' });
  } else if (typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    details.push({
      field: 'email',
      message: 'This value is not a valid email address.'
    });
  }
  if (password === undefined || password === null || password === '') {
    details.push({
      field: 'password',
      message: 'This value should not be blank.'
    });
  } else if (typeof password !== 'string') {
    details.push({ field: 'password', message: 'This value should be of type string.' });
  }
  if (requireRole) {
    const role = data.role;
    if (role === undefined || role === null || role === '') {
      details.push({ field: 'role', message: 'This value should not be blank.' });
    } else if (!['admin', 'player'].includes(role)) {
      details.push({ field: 'role', message: 'Choose a valid role.' });
    }
    if (role === 'player') {
      const tag = data.playerTag;
      if (tag === undefined || tag === null || tag === '') {
        details.push({
          field: 'playerTag',
          message: 'This value should not be blank.'
        });
      } else if (typeof tag !== 'string') {
        details.push({
          field: 'playerTag',
          message: 'This value should be of type string.'
        });
      } else if (tag.length < 3 || tag.length > 30) {
        details.push({
          field: 'playerTag',
          message:
            'Your first name must be at least 3 characters long and cannot be longer than 30 characters.'
        });
      }
    }
  }
  return details;
}

/** POST /api/register */
router.post('/register', (req, res) => {
  const data = req.body || {};
  const details = validateCredentials(data, { requireRole: true });
  if (details.length > 0) {
    return res.status(400).json(createValidationErrorResponse(details));
  }

  const { email, password, role, playerTag } = data;

  if (findUserByEmail(email)) {
    return res
      .status(422)
      .json(createErrorResponse('User email already exists', 422));
  }
  if (role === 'player') {
    const existing = db
      .prepare('SELECT id FROM users WHERE playerTag = ?')
      .get(playerTag);
    if (existing) {
      return res
        .status(422)
        .json(createErrorResponse('Player tag already exists', 422));
    }
  }

  const roles =
    role === 'admin'
      ? ['ROLE_ADMIN', 'IS_AUTHENTICATED_FULLY']
      : ['ROLE_USER', 'IS_AUTHENTICATED_FULLY'];
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO users (email, roles, password, playerTag, score, image, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      email,
      JSON.stringify(roles),
      hashPassword(password),
      role === 'player' ? playerTag : null,
      role === 'player' ? 0 : 0,
      role === 'player' ? '' : null,
      now,
      now
    );

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  const token = signToken(user);
  return res.json({
    user: serializeUser(user),
    message: 'Registered Successfully',
    token
  });
});

/** POST /api/login (also aliased on /login_check for lexik compatibility) */
function login(req, res) {
  const data = req.body || {};
  const details = validateCredentials(data, { requireRole: false });
  if (details.length > 0) {
    return res.status(400).json(createValidationErrorResponse(details));
  }
  const email = data.email || data.username;
  const password = data.password;
  const user = findUserByEmail(email);
  if (!user) {
    return res
      .status(400)
      .json(
        createErrorResponse('a User with these credentials does not exist ', 400)
      );
  }
  if (!verifyPassword(password, user.password)) {
    return res.status(400).json(createErrorResponse('Wrong password', 400));
  }
  const token = signToken(user);
  return res.json({
    user: serializeUser(user),
    message: 'Logged in Successfully',
    token
  });
}

router.post('/login', login);
router.post('/login_check', login);

router.post('/logout', (req, res) => {
  // Stateless JWT: the client discards the token.
  return res.json({ status: 'Logged out' });
});

export default router;

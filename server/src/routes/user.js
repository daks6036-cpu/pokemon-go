import { Router } from 'express';
import db from '../db.js';
import { authRequired, adminRequired, serializeUser, findUserById } from '../auth.js';
import { createErrorResponse } from '../utils.js';

const router = Router();

router.use(authRequired);

/** GET /api/user/me */
router.get('/me', (req, res) => {
  return res.json(serializeUser(req.user));
});

/** GET /api/user */
router.get('/', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  return res.json(users.map(serializeUser));
});

/** GET /api/user/:id */
router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = findUserById(id);
  if (!user) {
    return res.status(400).json(createErrorResponse('User does not exist', 400));
  }
  return res.json(serializeUser(user));
});

/** DELETE /api/user/delete/:id (admin) */
router.delete('/delete/:id', adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const user = findUserById(id);
  if (!user) {
    return res.status(400).json(createErrorResponse('User does not exist', 400));
  }
  db.prepare('UPDATE spawns SET ownerId = NULL WHERE ownerId = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return res.json({ status: 'User deleted' });
});

export default router;

import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import db, { IMAGES_DIR } from '../db.js';
import {
  authRequired,
  adminRequired,
  serializeUser,
  hashPassword,
  findUserByEmail
} from '../auth.js';
import { createErrorResponse, createValidationErrorResponse, EMAIL_REGEX } from '../utils.js';

const router = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: IMAGES_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      const base = path
        .basename(file.originalname, ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_');
      cb(null, `${base}_${crypto.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 5120 * 1024 }
});

router.use(authRequired);

function getPlayerRow(id) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!row || row.playerTag === null) return null;
  return row;
}

/** GET /api/player/leaderboard?page=&limit= */
router.get('/leaderboard', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 40));
  const offset = (page - 1) * limit;
  const players = db
    .prepare(
      `SELECT * FROM users WHERE playerTag IS NOT NULL
       ORDER BY score DESC, id ASC LIMIT ? OFFSET ?`
    )
    .all(limit, offset);
  return res.json(players.map(serializeUser));
});

/** POST /api/player  (update own profile, multipart/form-data) */
router.post('/', upload.single('image'), (req, res) => {
  const id = req.user.id;
  const player = getPlayerRow(id);
  if (!player) {
    return res
      .status(404)
      .json(createErrorResponse(`Player with id ${id} does not exist!`, 404));
  }

  const details = [];
  const playerTag = req.body?.playerTag;
  const email = req.body?.email;
  const password = req.body?.password;

  if (playerTag !== undefined && playerTag !== null && playerTag !== '') {
    if (typeof playerTag !== 'string') {
      details.push({ field: 'playerTag', message: 'This value should be of type string.' });
    } else if (playerTag.length < 3 || playerTag.length > 30) {
      details.push({
        field: 'playerTag',
        message:
          'Your first name must be at least 3 characters long and cannot be longer than 30 characters.'
      });
    } else {
      const other = db
        .prepare('SELECT id FROM users WHERE playerTag = ? AND id != ?')
        .get(playerTag, id);
      if (other) {
        return res
          .status(400)
          .json(
            createErrorResponse(
              `PlayerTag ${playerTag} already exists!. Please choose another one.`,
              400
            )
          );
      }
    }
  }
  if (
    email !== undefined &&
    email !== null &&
    email !== '' &&
    (typeof email !== 'string' || !EMAIL_REGEX.test(email))
  ) {
    details.push({
      field: 'email',
      message: 'This value is not a valid email address.'
    });
  }
  if (details.length > 0) {
    return res.status(400).json(createValidationErrorResponse(details));
  }

  if (playerTag) {
    db.prepare('UPDATE users SET playerTag = ?, updatedAt = ? WHERE id = ?').run(
      playerTag,
      new Date().toISOString(),
      id
    );
  }
  if (email) {
    const other = findUserByEmail(email);
    if (other && other.id !== id) {
      return res
        .status(400)
        .json(createErrorResponse('User email already exists', 400));
    }
    db.prepare('UPDATE users SET email = ?, updatedAt = ? WHERE id = ?').run(
      email,
      new Date().toISOString(),
      id
    );
  }
  if (password) {
    db.prepare('UPDATE users SET password = ?, updatedAt = ? WHERE id = ?').run(
      hashPassword(password),
      new Date().toISOString(),
      id
    );
  }

  // image: file upload, explicit empty string (removal), or untouched
  if (req.file) {
    if (player.image) {
      fs.rm(path.join(IMAGES_DIR, path.basename(player.image)), () => {});
    }
    db.prepare('UPDATE users SET image = ?, updatedAt = ? WHERE id = ?').run(
      req.file.filename,
      new Date().toISOString(),
      id
    );
  } else if (req.body?.image === '') {
    if (player.image) {
      fs.rm(path.join(IMAGES_DIR, path.basename(player.image)), () => {});
    }
    db.prepare('UPDATE users SET image = "", updatedAt = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
  }

  const updated = getPlayerRow(id);
  return res.json({
    message: 'Your profile has been updated successfuly',
    player: serializeUser(updated)
  });
});

/** DELETE /api/player (delete own account) */
router.delete('/', (req, res) => {
  const id = req.user.id;
  const player = getPlayerRow(id);
  if (!player) {
    return res
      .status(404)
      .json(createErrorResponse(`Player with id ${id} does not exist!`, 404));
  }
  deletePlayer(player);
  return res.json('player deleted successfuly');
});

/** DELETE /api/player/:id (admin) */
router.delete('/:id', adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const player = getPlayerRow(id);
  if (!player) {
    return res
      .status(404)
      .json(createErrorResponse(`Player with id ${id} does not exist!`, 404));
  }
  deletePlayer(player);
  return res.json('player deleted successfuly');
});

/** GET /api/player/:id */
router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  const player = getPlayerRow(id);
  if (!player) {
    return res
      .status(404)
      .json(createErrorResponse(`Player with id ${id} does not exist!`, 404));
  }
  return res.json(serializeUser(player));
});

function deletePlayer(player) {
  if (player.image) {
    fs.rm(path.join(IMAGES_DIR, path.basename(player.image)), () => {});
  }
  db.prepare('UPDATE spawns SET ownerId = NULL WHERE ownerId = ?').run(player.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(player.id);
}

export default router;

import { Router } from 'express';
import db from '../db.js';
import { authRequired, adminRequired, isAdmin } from '../auth.js';
import { serializeNotification, serializeUserNotification } from '../serializers.js';
import { createErrorResponse } from '../utils.js';
import { publishNotification } from '../mercure.js';

const router = Router();

router.use(authRequired);

function findUser(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
}

function userNotifications(userId, { page, limit } = {}) {
  if (page && limit) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    return db
      .prepare(
        `SELECT un.* FROM user_notifications un
         JOIN notifications n ON n.id = un.notificationId
         WHERE un.userId = ?
         ORDER BY n.date DESC, un.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(userId, l, (p - 1) * l);
  }
  return db
    .prepare(
      `SELECT un.* FROM user_notifications un
       JOIN notifications n ON n.id = un.notificationId
       WHERE un.userId = ?
       ORDER BY n.date DESC, un.id DESC
       LIMIT 50`
    )
    .all(userId);
}

/** GET /api/notification/user/unread/count?userid= */
router.get('/user/unread/count', (req, res) => {
  const userId = Number(req.query.userid ?? req.query.userId);
  const user = findUser(userId);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  const count = db
    .prepare(
      'SELECT COUNT(*) AS c FROM user_notifications WHERE userId = ? AND isRead = 0'
    )
    .get(userId).c;
  return res.json(count);
});

/** GET /api/notification/user/unread/fromDate?date=<timestamp> */
router.get('/user/unread/fromDate', (req, res) => {
  const userId = Number(req.query.userid ?? req.query.userId);
  const user = findUser(userId);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  const datetimestamp = req.query.date;
  if (datetimestamp === undefined || !isFinite(Number(datetimestamp))) {
    return res.status(400).json(createErrorResponse('Invalid date', 400));
  }
  const date = new Date(Number(datetimestamp));
  const rows = db
    .prepare(
      `SELECT un.* FROM user_notifications un
       JOIN notifications n ON n.id = un.notificationId
       WHERE un.userId = ? AND un.isRead = 0 AND n.date > ?
       ORDER BY n.date DESC`
    )
    .all(userId, date.toISOString());
  return res.json(rows.map(serializeUserNotification));
});

/** GET /api/notification/user/unread?userid= */
router.get('/user/unread', (req, res) => {
  const userId = Number(req.query.userid ?? req.query.userId);
  const user = findUser(userId);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  const rows = db
    .prepare('SELECT * FROM user_notifications WHERE userId = ? AND isRead = 0')
    .all(userId);
  return res.json(rows.map(serializeUserNotification));
});

/** GET /api/notification/user/read/count?userid= */
router.get('/user/read/count', (req, res) => {
  const userId = Number(req.query.userid ?? req.query.userId);
  const user = findUser(userId);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  const count = db
    .prepare(
      'SELECT COUNT(*) AS c FROM user_notifications WHERE userId = ? AND isRead = 1'
    )
    .get(userId).c;
  return res.json(count);
});

/** GET /api/notification/user/read?userid= */
router.get('/user/read', (req, res) => {
  const userId = Number(req.query.userid ?? req.query.userId);
  const user = findUser(userId);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  const rows = db
    .prepare('SELECT * FROM user_notifications WHERE userId = ? AND isRead = 1')
    .all(userId);
  return res.json(rows.map(serializeUserNotification));
});

/** GET /api/notification/user/:id?page=&rows= */
router.get('/user/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = findUser(id);
  if (!user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  if (!isAdmin(req.user) && req.user.id !== id) {
    return res.status(401).json(createErrorResponse('Unauthorized', 401));
  }
  const rows = userNotifications(id, { page: req.query.page, limit: req.query.rows ?? req.query.limit });
  return res.json(rows.map(serializeUserNotification));
});

/** GET /api/notification (admin) */
router.get('/', adminRequired, (req, res) => {
  const { page, rows } = req.query;
  if (page !== undefined && rows !== undefined) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const r = Math.min(500, Math.max(1, parseInt(rows, 10) || 20));
    const list = db
      .prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(r, (p - 1) * r);
    return res.json(list.map(serializeNotification));
  }
  const list = db.prepare('SELECT * FROM notifications ORDER BY id DESC').all();
  return res.json(list.map(serializeNotification));
});

/** GET /api/notification/:id */
router.get('/:id', (req, res) => {
  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(Number(req.params.id));
  return res.json(serializeNotification(notification));
});

/** POST /api/notification (admin) */
router.post('/', adminRequired, (req, res) => {
  const data = req.body || {};
  if (!data.notification) {
    return res.status(404).json(createErrorResponse('Notification not found', 404));
  }
  if (!data.notification.contenu) {
    return res.status(404).json(createErrorResponse('Contenu not found', 404));
  }
  const result = db
    .prepare('INSERT INTO notifications (contenu, date) VALUES (?, ?)')
    .run(data.notification.contenu, new Date().toISOString());
  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(result.lastInsertRowid);

  let users;
  if (!data.users) {
    users = db.prepare('SELECT * FROM users').all();
  } else {
    const ids = Array.isArray(data.users)
      ? data.users
      : Object.values(data.users).map((u) => (typeof u === 'object' ? u.id : u));
    users = ids
      .map((uid) => findUser(Number(uid)))
      .filter(Boolean);
  }
  for (const user of users) {
    db.prepare(
      'INSERT OR IGNORE INTO user_notifications (userId, notificationId, isRead) VALUES (?, ?, 0)'
    ).run(user.id, notification.id);
    publishNotification(user, notification);
  }
  return res.status(201).json(serializeNotification(notification));
});

/** POST /api/notification/read */
router.post('/read', (req, res) => {
  const data = req.body || {};
  if (!data.user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  if (!data.notification) {
    return res.status(404).json(createErrorResponse('Notification not found', 404));
  }
  const result = markRead(Number(data.user.id), Number(data.notification.id));
  if (!result) {
    return res.status(404).json(createErrorResponse('Notification not found', 404));
  }
  return res.json({ status: 'success', message: 'Notification read successfully' });
});

/** POST /api/notification/readMany */
router.post('/readMany', (req, res) => {
  const data = req.body || {};
  if (!data.user) {
    return res.status(404).json(createErrorResponse('User not found', 404));
  }
  if (!data.notifications) {
    return res.status(404).json(createErrorResponse('Notification not found', 404));
  }
  const ids = Array.isArray(data.notifications)
    ? data.notifications
    : Object.values(data.notifications);
  for (const id of ids) {
    markRead(Number(data.user.id), Number(id));
  }
  return res.json(null);
});

/** DELETE /api/notification/:id (admin) */
router.delete('/:id', adminRequired, (req, res) => {
  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(Number(req.params.id));
  if (!notification) {
    return res.status(404).json(createErrorResponse('Notification not found', 404));
  }
  db.prepare('DELETE FROM notifications WHERE id = ?').run(notification.id);
  return res.json(null);
});

function markRead(userId, notificationId) {
  const row = db
    .prepare('SELECT * FROM user_notifications WHERE userId = ? AND notificationId = ?')
    .get(userId, notificationId);
  if (!row) return false;
  db.prepare('UPDATE user_notifications SET isRead = 1 WHERE id = ?').run(row.id);
  return true;
}

export default router;

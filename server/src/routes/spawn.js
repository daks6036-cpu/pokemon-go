import { Router } from 'express';
import db from '../db.js';
import { authRequired, adminRequired } from '../auth.js';
import {
  serializeSpawn,
  getSpawnRow,
  spawnMercureBody
} from '../serializers.js';
import {
  getDistance,
  generateRandomLocation,
  createErrorResponse,
  createValidationErrorResponse,
  isFloat,
  isInt
} from '../utils.js';
import { publishSpawnUpdate, publishNotification } from '../mercure.js';

const router = Router();

router.use(authRequired);

/** POST /api/spawn/auto — random spawn near the player's position. */
router.post('/auto', (req, res) => {
  const data = req.body || {};
  const details = [];
  if (!isFloat(data.latitude)) {
    details.push({ field: 'latitude', message: 'This value should not be blank.' });
  }
  if (!isFloat(data.longitude)) {
    details.push({ field: 'longitude', message: 'This value should not be blank.' });
  }
  if (details.length > 0) {
    return res.status(400).json(createValidationErrorResponse(details));
  }

  autoSpawn(Number(data.latitude), Number(data.longitude));
  return res.json({});
});

/** POST /api/spawn (admin) */
router.post('/', adminRequired, (req, res) => {
  const data = req.body || {};
  const details = [];
  if (!isFloat(data.latitude)) {
    details.push({ field: 'latitude', message: 'This value should not be blank.' });
  }
  if (!isFloat(data.longitude)) {
    details.push({ field: 'longitude', message: 'This value should not be blank.' });
  }
  if (!isInt(data.radius)) {
    details.push({ field: 'radius', message: 'This value should not be blank.' });
  }
  if (!isInt(data.pokemonId)) {
    details.push({ field: 'pokemonId', message: 'This value should not be blank.' });
  }
  if (details.length > 0) {
    return res.status(400).json(createValidationErrorResponse(details));
  }

  const pokemon = db
    .prepare('SELECT * FROM pokemons WHERE id = ?')
    .get(Number(data.pokemonId));
  if (!pokemon) {
    return res
      .status(404)
      .json(createErrorResponse(`Pokemon of id ${data.pokemonId} not found`, 404));
  }

  const row = insertSpawn({
    latitude: Number(data.latitude),
    longitude: Number(data.longitude),
    radius: Number(data.radius),
    pokemonId: Number(data.pokemonId)
  });
  publishSpawnUpdate('spawn', spawnMercureBody(row));
  notifyAllUsers(`${pokemon.name} spawned Nearby!`);
  return res.json(serializeSpawn(row));
});

/** POST /api/spawn/catch */
router.post('/catch', (req, res) => {
  const data = req.body || {};
  if (!isInt(data.spawnId)) {
    return res.status(400).json(
      createValidationErrorResponse([
        { field: 'spawnId', message: 'This value should not be blank.' }
      ])
    );
  }
  const playerId = req.user.id;
  const spawn = getSpawnRow(Number(data.spawnId));
  if (!spawn) {
    return res
      .status(404)
      .json(createErrorResponse(`Spawn of id ${data.spawnId} not found`, 404));
  }
  if (spawn.ownerId !== null) {
    return res
      .status(400)
      .json(createErrorResponse(`Spawn of id ${data.spawnId} is already caught`, 400));
  }

  db.prepare(
    'UPDATE spawns SET ownerId = ?, captureDate = ? WHERE id = ?'
  ).run(playerId, new Date().toISOString(), spawn.id);

  const pokemon = db
    .prepare('SELECT * FROM pokemons WHERE id = ?')
    .get(spawn.pokemonId);
  db.prepare('UPDATE users SET score = score + ? WHERE id = ?').run(
    pokemon.baseScore,
    playerId
  );

  const updated = getSpawnRow(spawn.id);
  publishSpawnUpdate('capture', spawnMercureBody(updated));
  notifyOthers(playerId, `${req.user.playerTag ?? 'A player'} has caught ${pokemon.name}!`);
  return res.json(serializeSpawn(updated));
});

/** GET /api/spawn/history?date=all|week|month|... */
router.get('/history', (req, res) => {
  const dateParam = req.query.date || 'all';
  if (dateParam !== 'all') {
    const since = parseDateParam(dateParam);
    if (!since) {
      return res
        .status(400)
        .json(createErrorResponse('Invalid date parameter', 400));
    }
    const rows = db
      .prepare(
        `SELECT * FROM spawns WHERE ownerId = ? AND captureDate IS NOT NULL AND captureDate >= ?
         ORDER BY captureDate DESC`
      )
      .all(req.user.id, since.toISOString());
    return res.json(rows.map(serializeSpawn));
  }
  const rows = db
    .prepare(
      `SELECT * FROM spawns WHERE ownerId = ? ORDER BY captureDate DESC`
    )
    .all(req.user.id);
  return res.json(rows.map(serializeSpawn));
});

/** GET /api/spawn/near?latitude=&longitude= */
router.get('/near', (req, res) => {
  const { latitude, longitude } = req.query;
  if (latitude === undefined && longitude === undefined) {
    const rows = db
      .prepare('SELECT * FROM spawns WHERE ownerId IS NULL')
      .all();
    return res.json(rows.map(serializeSpawn));
  }
  if (latitude === undefined || longitude === undefined) {
    return res
      .status(400)
      .json(
        createErrorResponse(
          "latitude and longitude are required if you're looking for nearby spawns",
          400
        )
      );
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  const rows = db
    .prepare('SELECT * FROM spawns WHERE ownerId IS NULL')
    .all()
    .filter((row) => getDistance(lat, lng, row.latitude, row.longitude) <= row.radius);
  return res.json(rows.map(serializeSpawn));
});

/** GET /api/spawn/updates?datetime=YYYY-MM-DDTHH:MM:SSZ */
router.get('/updates', (req, res) => {
  const datetime = req.query.datetime;
  if (!datetime || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(datetime)) {
    return res.status(400).json(
      createValidationErrorResponse([
        {
          field: 'datetime',
          message: 'The datetime must be in the format "YYYY-MM-DDTHH:MM:SSZ".'
        }
      ])
    );
  }
  const date = new Date(datetime);
  const captured = db
    .prepare('SELECT id FROM spawns WHERE captureDate > ? ORDER BY captureDate DESC')
    .all(date.toISOString())
    .map((r) => ({ id: r.id }));
  const spawned = db
    .prepare('SELECT * FROM spawns WHERE spawnDate > ? ORDER BY spawnDate DESC')
    .all(date.toISOString())
    .map(serializeSpawn);
  return res.json({ captured, spawned });
});

/* ------------------------------------------------------------------ */

function insertSpawn({ latitude, longitude, radius, pokemonId }) {
  const result = db
    .prepare(
      `INSERT INTO spawns (latitude, longitude, radius, spawnDate, pokemonId, ownerId, captureDate)
       VALUES (?, ?, ?, ?, ?, NULL, NULL)`
    )
    .run(latitude, longitude, radius, new Date().toISOString(), pokemonId);
  return getSpawnRow(result.lastInsertRowid);
}

function autoSpawn(latitude, longitude) {
  const chance = 1;
  const precision = 1000;
  if (Math.floor(Math.random() * (precision + 1)) / precision <= chance) {
    const radius = 200;
    const [lat, lng] = generateRandomLocation(latitude, longitude, radius);
    const pokemons = db.prepare('SELECT * FROM pokemons').all();
    if (pokemons.length === 0) return;
    const pokemon = pokemons[Math.floor(Math.random() * pokemons.length)];
    const row = insertSpawn({
      latitude: lat,
      longitude: lng,
      radius: 1 + Math.floor(Math.random() * 1000),
      pokemonId: pokemon.id
    });
    publishSpawnUpdate('spawn', spawnMercureBody(row));
    notifyAllUsers(`${pokemon.name} spawned Nearby!`);
  }
}

function parseDateParam(param) {
  const match = String(param)
    .trim()
    .match(/^(\d{1,2})?\s*(second|minute|hour|day|week|month|year)s?$/i);
  if (!match) return null;
  const amount = match[1] ? parseInt(match[1], 10) : 1;
  const unit = match[2].toLowerCase();
  const ms = {
    second: 1000,
    minute: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    month: 30 * 24 * 60 * 60 * 1000,
    year: 365 * 24 * 60 * 60 * 1000
  }[unit];
  return new Date(Date.now() - amount * ms);
}

/* ----------------------- notifications side effects ----------------------- */

function createNotification(contenu) {
  const result = db
    .prepare('INSERT INTO notifications (contenu, date) VALUES (?, ?)')
    .run(contenu, new Date().toISOString());
  return db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(result.lastInsertRowid);
}

function attachNotification(userId, notification) {
  db.prepare(
    `INSERT OR IGNORE INTO user_notifications (userId, notificationId, isRead)
     VALUES (?, ?, 0)`
  ).run(userId, notification.id);
  publishNotification({ id: userId }, notification);
}

function notifyAllUsers(contenu) {
  const notification = createNotification(contenu);
  const users = db.prepare('SELECT id FROM users').all();
  for (const user of users) attachNotification(user.id, notification);
}

function notifyOthers(excludedUserId, contenu) {
  const notification = createNotification(contenu);
  const users = db
    .prepare('SELECT id FROM users WHERE id != ?')
    .all(excludedUserId);
  for (const user of users) attachNotification(user.id, notification);
}

export default router;

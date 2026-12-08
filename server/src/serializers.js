import db from './db.js';
import { phpDate } from './utils.js';
import { serializeUser } from './auth.js';

export function getPokemonRow(id) {
  return db.prepare('SELECT * FROM pokemons WHERE id = ?').get(id) || null;
}

export function getSpawnRow(id) {
  return db.prepare('SELECT * FROM spawns WHERE id = ?').get(id) || null;
}

export function serializePokemon(row) {
  if (!row) return null;
  return {
    id: row.id,
    baseScore: row.baseScore,
    description: row.description,
    image: row.image,
    model3D: row.model3D,
    name: row.name
  };
}

/** Port of Spawn::jsonSerialize. */
export function serializeSpawn(row) {
  if (!row) return null;
  const pokemon = getPokemonRow(row.pokemonId);
  const owner = row.ownerId
    ? db.prepare('SELECT * FROM users WHERE id = ?').get(row.ownerId)
    : null;
  return {
    id: row.id,
    latitude: row.latitude,
    longitude: row.longitude,
    range: row.radius,
    radius: row.radius,
    spawnDate: phpDate(row.spawnDate),
    pokemon: serializePokemon(pokemon),
    owner: serializeUser(owner),
    captureDate: phpDate(row.captureDate)
  };
}

/** Port of Notification::jsonSerialize. */
export function serializeNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    contenu: row.contenu,
    date: new Date(row.date).getTime()
  };
}

/** Port of UserNotification::jsonSerialize. */
export function serializeUserNotification(row) {
  if (!row) return null;
  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(row.notificationId);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.userId);
  return {
    id: row.id,
    isRead: !!row.isRead,
    notification: serializeNotification(notification),
    user: serializeUser(user)
  };
}

/** Body pushed over Mercure for spawn events (mirrors SpawnService::publishSpawnUpdate). */
export function spawnMercureBody(row) {
  const pokemon = getPokemonRow(row.pokemonId);
  const owner = row.ownerId
    ? db.prepare('SELECT * FROM users WHERE id = ?').get(row.ownerId)
    : null;
  return {
    id: row.id,
    latitude: row.latitude,
    longitude: row.longitude,
    owner: serializeUser(owner),
    pokemon: serializePokemon(pokemon),
    captureDate: phpDate(row.captureDate)
  };
}

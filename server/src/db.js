import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';
import { generateRandomLocation } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '..', 'data');
export const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'pokemon.db');
export const IMAGES_DIR = path.join(DATA_DIR, 'files', 'images');
export const MODELS_DIR = path.join(DATA_DIR, 'files', '3Dmodels');

for (const dir of [DATA_DIR, IMAGES_DIR, MODELS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  roles TEXT NOT NULL DEFAULT '[]',
  password TEXT NOT NULL,
  playerTag TEXT UNIQUE,
  score INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt TEXT,
  updatedAt TEXT
);

CREATE TABLE IF NOT EXISTS pokemons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  baseScore INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  image TEXT,
  model3D TEXT,
  name TEXT NOT NULL,
  createdAt TEXT,
  updatedAt TEXT
);

CREATE TABLE IF NOT EXISTS spawns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  radius INTEGER NOT NULL,
  spawnDate TEXT NOT NULL,
  pokemonId INTEGER NOT NULL REFERENCES pokemons(id) ON DELETE CASCADE,
  ownerId INTEGER REFERENCES users(id) ON DELETE SET NULL,
  captureDate TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contenu TEXT NOT NULL,
  date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notificationId INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  isRead INTEGER NOT NULL DEFAULT 0,
  UNIQUE(userId, notificationId)
);

CREATE INDEX IF NOT EXISTS idx_spawns_owner ON spawns(ownerId);
CREATE INDEX IF NOT EXISTS idx_spawns_pokemon ON spawns(pokemonId);
CREATE INDEX IF NOT EXISTS idx_un_user ON user_notifications(userId);
CREATE INDEX IF NOT EXISTS idx_un_notification ON user_notifications(notificationId);
`);

/* ------------------------------------------------------------------ */
/* Seed data                                                           */
/* ------------------------------------------------------------------ */

const POKEMONS = [
  {
    name: 'Bulbasaur',
    baseScore: 50,
    description:
      'A strange seed was planted on its back at birth. The plant sprouts and grows with this Pokemon.',
    image: 'bulbasaur.png',
    model3D: null
  },
  {
    name: 'Charmander',
    baseScore: 75,
    description:
      'Obviously prefers hot places. When it rains, steam is said to spout from the tip of its tail.',
    image: 'charizard.png',
    model3D: null
  },
  {
    name: 'Eevee',
    baseScore: 100,
    description:
      'Its genetic code is irregular. It may mutate if it is exposed to radiation from element stones.',
    image: 'eevee.png',
    model3D: null
  }
];

// Home base used for the initial spawns (Panipat, Haryana, IN)
const HOME = { latitude: 29.3909, longitude: 76.9635 };

export function seedDatabase() {
  const pokemonCount = db.prepare('SELECT COUNT(*) AS c FROM pokemons').get().c;
  if (pokemonCount === 0) {
    const insert = db.prepare(
      `INSERT INTO pokemons (baseScore, description, image, model3D, name, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const now = new Date().toISOString();
    for (const p of POKEMONS) {
      insert.run(p.baseScore, p.description, p.image, p.model3D, p.name, now, now);
    }
    console.log(`[seed] inserted ${POKEMONS.length} pokemons`);
  }

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@pokemongo.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const adminExists = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(adminEmail);
  if (!adminExists) {
    db.prepare(
      `INSERT INTO users (email, roles, password, playerTag, score, image, createdAt, updatedAt)
       VALUES (?, ?, ?, NULL, 0, NULL, ?, ?)`
    ).run(
      adminEmail,
      JSON.stringify(['ROLE_ADMIN', 'IS_AUTHENTICATED_FULLY']),
      hashPassword(adminPassword),
      new Date().toISOString(),
      new Date().toISOString()
    );
    console.log(`[seed] created admin user ${adminEmail}`);
  }

  const spawnCount = db.prepare('SELECT COUNT(*) AS c FROM spawns').get().c;
  if (spawnCount === 0) {
    const pokemons = db.prepare('SELECT id FROM pokemons').all();
    const insert = db.prepare(
      `INSERT INTO spawns (latitude, longitude, radius, spawnDate, pokemonId, ownerId, captureDate)
       VALUES (?, ?, ?, ?, ?, NULL, NULL)`
    );
    const now = new Date().toISOString();
    for (let i = 0; i < 12; i++) {
      const [lat, lng] = generateRandomLocation(
        HOME.latitude,
        HOME.longitude,
        1500
      );
      const pokemon = pokemons[Math.floor(Math.random() * pokemons.length)];
      insert.run(lat, lng, 5, now, pokemon.id);
    }
    console.log('[seed] inserted 12 spawns around the home location');
  }
}

export default db;

import db, { seedDatabase } from './db.js';

seedDatabase();
const counts = {
  users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
  pokemons: db.prepare('SELECT COUNT(*) AS c FROM pokemons').get().c,
  spawns: db.prepare('SELECT COUNT(*) AS c FROM spawns').get().c,
  notifications: db.prepare('SELECT COUNT(*) AS c FROM notifications').get().c
};
console.log('Database seeded:', counts);

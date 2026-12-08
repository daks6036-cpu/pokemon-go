import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import db, { seedDatabase } from './db.js';
import { mercureMiddleware } from './mercure.js';
import { FRONTEND_DIST_DIR } from './paths.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';
import playerRoutes from './routes/player.js';
import pokemonRoutes from './routes/pokemon.js';
import spawnRoutes from './routes/spawn.js';
import notificationRoutes from './routes/notification.js';
import fileRoutes from './routes/file.js';

seedDatabase();

const app = express();

app.disable('x-powered-by');
app.use(
  cors({
    origin: '*',
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  })
);
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

/* ------------------------------- API ------------------------------- */
app.get('/api/health', (req, res) => {
  const pokemons = db.prepare('SELECT COUNT(*) AS c FROM pokemons').get().c;
  const spawns = db.prepare('SELECT COUNT(*) AS c FROM spawns').get().c;
  const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  return res.json({ status: 'ok', pokemons, spawns, users });
});

app.use('/api', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/player', playerRoutes);
app.use('/api/pokemon', pokemonRoutes);
app.use('/api/spawn', spawnRoutes);
app.use('/api/notification', notificationRoutes);
app.use('/api/public', fileRoutes);

app.use('/api', (req, res) => {
  return res.status(404).json({
    error: { code: 404, message: `No route for ${req.method} ${req.originalUrl}` }
  });
});

/* --------------------- Mercure-compatible SSE hub ------------------ */
app.get('/.well-known/mercure', mercureMiddleware);

/* --------------------------- Frontend ------------------------------ */
if (fs.existsSync(FRONTEND_DIST_DIR)) {
  app.use(
    express.static(FRONTEND_DIST_DIR, {
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );
  app.get('*', (req, res, next) => {
    if (req.method !== 'GET') return next();
    const indexFile = path.join(FRONTEND_DIST_DIR, 'index.html');
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: { code: 404, message: 'Not found' } });
    }
    return res.sendFile(indexFile, (err) => {
      if (err) return res.status(500).send('Frontend build not found');
    });
  });
} else {
  app.get('/', (req, res) => {
    res
      .status(200)
      .send(
        '<h1>Pokemon Go API</h1><p>Frontend build not found. Run <code>npm run build</code> in the frontend directory.</p>'
      );
  });
}

/* ---------------------------- Errors ------------------------------- */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.name === 'MulterError' ? 400 : err.status || 500;
  return res.status(status).json({
    error: { code: status, message: err.message || 'Internal Server Error' }
  });
});

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`Pokemon Go server listening on http://${HOST}:${PORT}`);
  console.log(`API base: http://${HOST}:${PORT}/api`);
  console.log(`Mercure hub: http://${HOST}:${PORT}/.well-known/mercure`);
});

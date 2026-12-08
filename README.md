# Pokemon Go clone

A fullstack web app that reproduces the Pokemon Go concept: players move around
on a real map, Pokemon spawn near their position, and they can walk to a spawn
and capture it (with a 3D capture scene) to score points. It includes a
leaderboard, a Pokedex, capture statistics, notifications and an admin
dashboard.

## Stack

| Layer      | Technology                                                        |
| ---------- | ----------------------------------------------------------------- |
| Frontend   | React 18, TypeScript, Vite, Tailwind, MUI, Three.js, Leaflet (OSM) |
| Backend    | Node.js + Express (faithful port of the original Symfony 6 API)    |
| Database   | SQLite (file based, no external service required)                  |
| Auth       | JWT (Bearer tokens) with bcrypt password hashing                   |
| Real-time  | Mercure-compatible Server-Sent Events hub (`/.well-known/mercure`) |
| PWA        | Installable, service worker precaches the app shell                |

The original backend was Symfony 6 + MySQL + Mercure (`backend/`). It is kept
in the repository for reference; the runnable port lives in `server/` and
implements the same routes, validation rules, serialization format and
real-time topics, so the original React frontend works unchanged.

## Quick start

Requirements: **Node.js >= 22.5** (for the built-in `node:sqlite` module).

```bash
# from the repository root
npm run install:all     # install server + frontend dependencies
npm run build           # build the frontend into frontend/dist
npm start               # start the app on http://localhost:3000
```

Open <http://localhost:3000>. There is **no sign-in screen**: the first time the
app loads it silently creates a persistent guest player account (stored in the
browser's localStorage) and you can play immediately. The player tag can be
changed later on the profile page.

Development mode (hot reload frontend + API proxy):

```bash
npm start               # terminal 1: API on :3000
npm run dev:frontend    # terminal 2: Vite dev server on :5173 (proxies /api)
```

### Deploying to a server / container

```bash
docker build -t pokemon-go .
docker run -p 3000:3000 -v pokemon-data:/app/server/data pokemon-go
```

Or copy the repository to any Node 22 host and run `npm run install:all &&
npm run build && npm start`. Set `PORT` to change the listening port.

> Browsers only allow geolocation on secure origins (HTTPS or localhost).
> When deploying to a real domain, put the app behind HTTPS.

## Default accounts and data

The database is created automatically on first start and seeded with:

- **Admin**: `admin@pokemongo.com` / `admin123` (override with `ADMIN_EMAIL` /
  `ADMIN_PASSWORD` env vars). Admin routes (creating pokemons, broadcasting
  notifications, ...) are API-only — there is no admin sign-in screen.
- **Pokemon**: Bulbasaur, Charmander and Eevee (more can be created through the
  API, see below).
- **Spawns**: 12 spawns around Panipat, Haryana (the home location used for
  seeding). The home location can be changed in `server/src/db.js`.
- **Players**: every visitor is signed in automatically as a guest player, so
  no account has to be created up front.

While playing, the app calls `/api/spawn/auto` every 5 minutes, which creates a
new spawn within 200 m of the player's position.

## Feature map

| Feature                    | UI path                                   |
| -------------------------- | ----------------------------------------- |
| Live map with spawns       | `/` (Home)                                |
| 3D capture scene           | pokeball button on the map                |
| Leaderboard                | `/leaderboard`                            |
| Notifications              | `/notifications`                          |
| Pokedex                    | `/pokedex`                                |
| Capture statistics         | `/insights`                               |
| Profile / avatar           | `/profile`                                |

## HTTP API (selected routes)

All routes are prefixed with `/api`. Authenticated routes expect
`Authorization: Bearer <token>`.

| Method | Route                                   | Description                          |
| ------ | --------------------------------------- | ------------------------------------ |
| POST   | `/register`                             | Create a player or admin account     |
| POST   | `/login`                                | Log in, returns `{user, token}`      |
| GET    | `/user/me`                              | Current user                         |
| GET    | `/player/leaderboard?page=&limit=`      | Players ordered by score             |
| GET    | `/player/{id}`                          | Player profile                       |
| POST   | `/player`                               | Update profile (multipart)           |
| GET    | `/pokemon`                              | `{list: [...]}`                      |
| POST   | `/pokemon`                              | Create pokemon (admin, multipart)    |
| POST   | `/pokemon/{id}`                         | Update pokemon (admin, multipart)    |
| DELETE | `/pokemon/{id}`                         | Delete pokemon (admin)               |
| POST   | `/spawn/auto`                           | Random spawn near the player         |
| POST   | `/spawn`                                | Add a spawn (admin)                  |
| POST   | `/spawn/catch`                          | Catch a spawn                        |
| GET    | `/spawn/near?latitude=&longitude=`      | Nearby (or all uncaught) spawns      |
| GET    | `/spawn/history?date=all\|week\|month`  | Capture history of the player        |
| GET    | `/spawn/updates?datetime=`              | Spawns/captures since a date         |
| GET    | `/notification/user/{id}`               | Notifications of a user              |
| POST   | `/notification/readMany`                | Mark notifications as read           |
| POST   | `/notification`                         | Broadcast/create notification (admin)|
| GET    | `/public/image/{filename}`              | Uploaded/seeded images               |
| GET    | `/public/file/{filename}`               | Uploaded 3D models                   |
| GET    | `/.well-known/mercure?topic=...`        | SSE stream (real-time updates)       |

Real-time topics:

- `https://mercure-updates/spawn/` — `{type: "spawn" | "capture" | "spawnDelete", body: Spawn}`
- `https://mercure-updates/users/{id}` — `{type: "notification", body: Notification}`

## Configuration (environment variables)

| Variable         | Default                      | Purpose                          |
| ---------------- | ---------------------------- | -------------------------------- |
| `PORT`           | `3000`                       | HTTP port                        |
| `HOST`           | `0.0.0.0`                    | Bind address                     |
| `JWT_SECRET`     | `pokemon-go-dev-secret...`   | JWT signing secret               |
| `JWT_TTL`        | `365d`                       | Session lifetime (no re-sign-in) |
| `ADMIN_EMAIL`    | `admin@pokemongo.com`        | Seeded admin email               |
| `ADMIN_PASSWORD` | `admin123`                   | Seeded admin password            |
| `DATA_DIR`       | `server/data`                | SQLite + uploads directory       |

## Project structure

```
frontend/          React + TypeScript SPA (Vite, PWA)
server/            Node.js port of the Symfony API
  src/index.js     Express app: API + SSE hub + static frontend
  src/db.js        SQLite schema + seed data
  src/auth.js      JWT + bcrypt + serialization
  src/mercure.js   Mercure-compatible SSE hub
  src/routes/      One router per resource
backend/           Original Symfony 6 backend (reference, not required)
```

## Credits

Original project by Amina Ghannem, Malek ben Senoussi, Mohamed Rebai,
Skander Tebourbi and Yasmine Kharrat.

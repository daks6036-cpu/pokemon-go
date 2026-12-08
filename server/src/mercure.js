/**
 * Minimal Mercure-compatible SSE hub.
 *
 * The original app publishes updates to the Mercure hub at
 * /.well-known/mercure and the frontend subscribes with EventSource to the
 * topics:
 *   - https://mercure-updates/spawn/
 *   - https://mercure-updates/users/{id}
 * This module implements the same wire protocol (Server-Sent Events) so the
 * React client works unchanged.
 */

const subscribers = new Set();
let lastEventId = 0;

export function mercureMiddleware(req, res, next) {
  const raw = req.query.topic;
  const topics = raw === undefined ? [] : [].concat(raw);
  if (topics.length === 0) {
    return next();
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.write('retry: 3000\n\n');

  const subscriber = { res, topics };
  subscribers.add(subscriber);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* connection already gone */
    }
  }, 25000);

  const cleanup = () => {
    clearInterval(heartbeat);
    subscribers.delete(subscriber);
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
}

function topicMatches(subscribed, topic) {
  return subscribed === topic || subscribed === '*';
}

export function publish(topic, data) {
  const frame = `id: ${++lastEventId}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const subscriber of subscribers) {
    if (subscriber.topics.some((t) => topicMatches(t, topic))) {
      try {
        subscriber.res.write(frame);
      } catch {
        subscribers.delete(subscriber);
      }
    }
  }
}

/* ------------------------- domain publishers ------------------------ */

export function publishSpawnUpdate(type, spawn) {
  publish('https://mercure-updates/spawn/', { type, body: spawn });
}

export function publishNotification(user, notification) {
  publish(`https://mercure-updates/users/${user.id}`, {
    type: 'notification',
    body: {
      id: notification.id,
      contenu: notification.contenu,
      date: new Date(notification.date).getTime(),
      user: user.id
    }
  });
}

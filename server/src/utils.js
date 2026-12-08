/* Shared helpers, ported from the Symfony backend (src/Functions). */

export function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

/** Great-circle distance in kilometres (Haversine), like App\Functions\getDistance. */
export function getDistance(lat1, lon1, lat2, lon2) {
  const r = 6371;
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.asin(Math.sqrt(a));
  return r * c;
}

/** Random point within `r` metres of (lat, lng), like App\Functions\generateRandomLocation. */
export function generateRandomLocation(lat, lng, r) {
  const latRad = deg2rad(lat);
  const lngRad = deg2rad(lng);
  const earthRadius = 6378137;
  const distance = r / earthRadius;
  const rand = Math.random() * 2 * Math.PI;
  const lat2 = Math.asin(
    Math.sin(latRad) * Math.cos(distance) +
      Math.cos(latRad) * Math.sin(distance) * Math.cos(rand)
  );
  const lng2 =
    lngRad +
    Math.atan2(
      Math.sin(rand) * Math.sin(distance) * Math.cos(latRad),
      Math.cos(distance) - Math.sin(latRad) * Math.sin(lat2)
    );
  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
}

/**
 * PHP serializes DateTime objects to {"date":"...","timezone_type":3,"timezone":"UTC"}
 * when json_encode hits them (see StatPage which reads captureDate.date).
 */
export function phpDate(isoString) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n, size = 2) => String(n).padStart(size, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate()
  )} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(
    d.getUTCSeconds()
  )}.000000`;
  return { date, timezone_type: 3, timezone: 'UTC' };
}

export function isFloat(value) {
  return value !== null && value !== undefined && value !== '' && !Number.isNaN(Number(value));
}

export function isInt(value) {
  return isFloat(value) && Number.isInteger(Number(value));
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createErrorResponse(message, status) {
  return { error: { code: status, message } };
}

export function createValidationErrorResponse(details) {
  return {
    error: {
      code: 400,
      message: 'Validation error',
      details: details.map((d) => ({ field: d.field, message: d.message }))
    }
  };
}

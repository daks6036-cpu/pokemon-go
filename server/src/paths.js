import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Repository layout: <root>/server/src/paths.js */
export const SERVER_DIR = path.resolve(__dirname, '..');
export const ROOT_DIR = path.resolve(SERVER_DIR, '..');
export const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
export const FRONTEND_DIST_DIR = process.env.FRONTEND_DIST_DIR
  ? path.resolve(process.env.FRONTEND_DIST_DIR)
  : path.join(FRONTEND_DIR, 'dist');
export const FRONTEND_PUBLIC_DIR = path.join(FRONTEND_DIR, 'public');

import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { IMAGES_DIR, MODELS_DIR } from '../db.js';
import { FRONTEND_PUBLIC_DIR } from '../paths.js';

const router = Router();

const IMAGE_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml'
};

function safePath(baseDir, filename) {
  const clean = path.basename(filename);
  const full = path.join(baseDir, clean);
  if (!full.startsWith(path.resolve(baseDir))) return null;
  return full;
}

function sendFile(res, filePath, contentType) {
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({
      error: { code: 404, message: 'File was not found' }
    });
  }
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(filePath).pipe(res);
}

/** GET /api/public/image/:filename */
router.get('/image/:filename', (req, res) => {
  const filename = req.params.filename;
  const ext = path.extname(filename).toLowerCase();
  const contentType = IMAGE_TYPES[ext] || 'image/jpg';

  const candidates = [
    safePath(IMAGES_DIR, filename),
    safePath(path.join(FRONTEND_PUBLIC_DIR, 'images'), filename)
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return sendFile(res, candidate, contentType);
    }
  }
  return res.status(404).json({
    error: { code: 404, message: `File ${filename} was not found` }
  });
});

/** GET /api/public/file/:filename (3D models) */
router.get('/file/:filename', (req, res) => {
  const filename = req.params.filename;
  const ext = path.extname(filename).toLowerCase();
  const contentType = ext === '.gltf' || ext === '.glb' ? 'model/gltf-binary' : 'application/octet-stream';
  return sendFile(res, safePath(MODELS_DIR, filename), contentType);
});

export default router;

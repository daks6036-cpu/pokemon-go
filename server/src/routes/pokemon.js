import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import db, { IMAGES_DIR, MODELS_DIR } from '../db.js';
import { authRequired, adminRequired } from '../auth.js';
import { serializePokemon, getPokemonRow } from '../serializers.js';
import { createErrorResponse, createValidationErrorResponse } from '../utils.js';

const router = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, file.fieldname === 'imageFile' ? IMAGES_DIR : MODELS_DIR);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      const base = path
        .basename(file.originalname, ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_');
      cb(null, `${base}_${crypto.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.use(authRequired);

function validatePokemon(data, files, { partial }) {
  const details = [];
  const image = files?.imageFile?.[0] || null;
  const model3D = files?.modelFile?.[0] || null;

  if (!partial || data.name !== undefined) {
    if (!data.name || typeof data.name !== 'string') {
      details.push({ field: 'name', message: 'This value should not be blank.' });
    }
  }
  if (!partial || data.description !== undefined) {
    if (!data.description || typeof data.description !== 'string') {
      details.push({
        field: 'description',
        message: 'This value should not be blank.'
      });
    }
  }
  if (!partial || data.baseScore !== undefined) {
    if (data.baseScore === undefined || data.baseScore === null || data.baseScore === '') {
      details.push({
        field: 'baseScore',
        message: 'This value should not be blank.'
      });
    } else if (!/^\d+$/.test(String(data.baseScore))) {
      details.push({
        field: 'baseScore',
        message: 'The value should be an integer'
      });
    }
  }
  if (!partial) {
    if (!image) {
      details.push({ field: 'image', message: 'This value should not be blank.' });
    } else if (!['.jpg', '.jpeg', '.png'].includes(path.extname(image.originalname).toLowerCase())) {
      details.push({
        field: 'image',
        message: 'Please upload a valid image: (verify size and extension)'
      });
    }
    if (!model3D) {
      details.push({ field: 'model3D', message: 'This value should not be blank.' });
    } else if (!['.gltf', '.fbx', '.txt'].includes(path.extname(model3D.originalname).toLowerCase())) {
      details.push({
        field: 'model3D',
        message: 'Please upload a valid 3D model: (verify size and extension)'
      });
    }
  }
  return details;
}

/** GET /api/pokemon */
router.get('/', (req, res) => {
  const list = db.prepare('SELECT * FROM pokemons ORDER BY id ASC').all();
  return res.json({ list: list.map(serializePokemon) });
});

/** GET /api/pokemon/:id */
router.get('/:id', (req, res) => {
  const pokemon = getPokemonRow(Number(req.params.id));
  if (!pokemon) {
    return res
      .status(404)
      .json(createErrorResponse(`Pokemon with id ${req.params.id} not found`, 404));
  }
  return res.json(serializePokemon(pokemon));
});

/** POST /api/pokemon (admin, multipart: imageFile + modelFile) */
router.post(
  '/',
  adminRequired,
  upload.fields([
    { name: 'imageFile', maxCount: 1 },
    { name: 'modelFile', maxCount: 1 }
  ]),
  (req, res) => {
    const data = req.body || {};
    const files = req.files || {};
    const details = validatePokemon(data, files, { partial: false });
    if (details.length > 0) {
      removeUploaded(files);
      return res.status(400).json(createValidationErrorResponse(details));
    }
    const now = new Date().toISOString();
    const result = db
      .prepare(
        `INSERT INTO pokemons (baseScore, description, image, model3D, name, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        parseInt(data.baseScore, 10),
        data.description,
        files.imageFile[0].filename,
        files.modelFile[0].filename,
        data.name,
        now,
        now
      );
    return res.json(serializePokemon(getPokemonRow(result.lastInsertRowid)));
  }
);

/** POST /api/pokemon/:id (admin, multipart, partial update) */
router.post(
  '/:id',
  adminRequired,
  upload.fields([
    { name: 'imageFile', maxCount: 1 },
    { name: 'modelFile', maxCount: 1 }
  ]),
  (req, res) => {
    const id = Number(req.params.id);
    const pokemon = getPokemonRow(id);
    if (!pokemon) {
      removeUploaded(req.files || {});
      return res
        .status(404)
        .json(createErrorResponse(`Pokemon of id ${id} not found`, 404));
    }
    const data = req.body || {};
    const files = req.files || {};
    const details = validatePokemon(data, files, { partial: true });
    if (details.length > 0) {
      removeUploaded(files);
      return res.status(400).json(createValidationErrorResponse(details));
    }

    const fields = [];
    const values = [];
    if (data.name) {
      fields.push('name = ?');
      values.push(data.name);
    }
    if (data.description) {
      fields.push('description = ?');
      values.push(data.description);
    }
    if (data.baseScore) {
      fields.push('baseScore = ?');
      values.push(parseInt(data.baseScore, 10));
    }
    if (files.imageFile) {
      if (pokemon.image) {
        fs.rm(path.join(IMAGES_DIR, path.basename(pokemon.image)), () => {});
      }
      fields.push('image = ?');
      values.push(files.imageFile[0].filename);
    }
    if (files.modelFile) {
      if (pokemon.model3D) {
        fs.rm(path.join(MODELS_DIR, path.basename(pokemon.model3D)), () => {});
      }
      fields.push('model3D = ?');
      values.push(files.modelFile[0].filename);
    }
    if (fields.length > 0) {
      fields.push('updatedAt = ?');
      values.push(new Date().toISOString());
      values.push(id);
      db.prepare(`UPDATE pokemons SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return res.json(serializePokemon(getPokemonRow(id)));
  }
);

/** DELETE /api/pokemon/:id (admin) */
router.delete('/:id', adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const pokemon = getPokemonRow(id);
  if (!pokemon) {
    return res
      .status(404)
      .json(createErrorResponse(`Pokemon of id ${id} not found`, 404));
  }
  if (pokemon.image) {
    fs.rm(path.join(IMAGES_DIR, path.basename(pokemon.image)), () => {});
  }
  if (pokemon.model3D) {
    fs.rm(path.join(MODELS_DIR, path.basename(pokemon.model3D)), () => {});
  }
  db.prepare('DELETE FROM pokemons WHERE id = ?').run(id);
  return res.json({ message: 'deleted succesfully' });
});

function removeUploaded(files) {
  for (const list of Object.values(files)) {
    for (const file of list) {
      fs.rm(file.path, () => {});
    }
  }
}

export default router;

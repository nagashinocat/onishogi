// Shrinks the Meshy oni models into web/public/models/<team>-<role>.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SRC_DIR = process.env.ONI_SRC_DIR || '/mnt/user-data/uploads';
const OUT_DIR = fileURLToPath(new URL('../web/public/models/', import.meta.url));
const RATIO = 0.012, ERROR = 0.002, TEX = 512, QUALITY = 85;
const MAX_FILE = 1024 * 1024, MAX_TOTAL = 6 * 1024 * 1024, MIN_VERTS = 8000, MAX_VERTS = 20000;

const MODELS = {
  Cheerful_Little_Oni: 'red-melee', Cheerful_Oni_Warrior: 'red-balance', Cupid_Oni: 'red-ranged', Oni_Healer: 'red-healer',
  Little_Blue_Oni: 'blue-melee', Cloudhorn_Guardian: 'blue-balance', Cheerful_Oni_Archer: 'blue-ranged', Potion_Sprite: 'blue-healer',
};

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
mkdirSync(OUT_DIR, { recursive: true });
const { readdirSync } = await import('node:fs');
const files = readdirSync(SRC_DIR);
const errors = [];
let total = 0;

for (const [name, out] of Object.entries(MODELS)) {
  const src = files.find((f) => f.startsWith(`Meshy_AI_${name}_`) && f.endsWith('.glb'));
  if (!src) { errors.push(`${name}: source not found`); continue; }
  const doc = await io.read(path.join(SRC_DIR, src));
  for (const m of doc.getRoot().listMeshes()) m.setExtras({});
  for (const n of doc.getRoot().listNodes()) n.setExtras({});
  await doc.transform(
    dedup(), weld({}),
    simplify({ simplifier: MeshoptSimplifier, ratio: RATIO, error: ERROR }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEX, TEX], quality: QUALITY }),
    prune(),
  );
  const file = path.join(OUT_DIR, `${out}.glb`);
  await io.write(file, doc);
  let verts = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) verts += p.getAttribute('POSITION').getCount();
  const size = statSync(file).size;
  total += size;
  console.log(`${out}.glb  verts ${verts}  size ${(size / 1024).toFixed(0)} KB`);
  if (size > MAX_FILE) errors.push(`${out}: size ${size} > ${MAX_FILE}`);
  if (verts < MIN_VERTS || verts > MAX_VERTS) errors.push(`${out}: verts ${verts} outside ${MIN_VERTS}-${MAX_VERTS}`);
}
console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);
if (total > MAX_TOTAL) errors.push(`total ${total} > ${MAX_TOTAL}`);
if (errors.length) { console.error('FAILED:\n' + errors.join('\n')); process.exit(1); }

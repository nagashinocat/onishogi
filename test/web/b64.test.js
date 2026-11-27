import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { base64ToArrayBuffer } from '../../web/src/render/b64.js';

test('base64 を元のバイト列に戻す（改行や空白があっても）', () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) & 255);
  const text = Buffer.from(bytes).toString('base64').replace(/(.{40})/g, '$1\n');
  assert.deepEqual(new Uint8Array(base64ToArrayBuffer(text)), bytes);
});

test('実際の .glb も往復で同じ（先頭は glTF の印）', () => {
  const glb = readFileSync(new URL('../../web/public/models/red-melee.glb', import.meta.url));
  const back = new Uint8Array(base64ToArrayBuffer(glb.toString('base64')));
  assert.equal(Buffer.compare(Buffer.from(back), glb), 0);
  assert.equal(Buffer.from(back.subarray(0, 4)).toString(), 'glTF');
});

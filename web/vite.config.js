import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// .glb を置けないホスト用：dist/models/<key>.glb を base64 の <key>.glb.txt としても書く
const glbAsText = {
  name: 'glb-as-base64-txt',
  apply: 'build',
  closeBundle() {
    const dir = join(fileURLToPath(new URL('.', import.meta.url)), 'dist', 'models');
    for (const f of readdirSync(dir)) {
      if (f.endsWith('.glb')) writeFileSync(join(dir, `${f}.txt`), readFileSync(join(dir, f)).toString('base64'));
    }
  },
};

export default defineConfig({
  plugins: [glbAsText],
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  server: { host: true, fs: { allow: [repoRoot] } },
  // three.js を含む1つの塊（約800kB、gzip 220kB）でよい。分けても最初の画面で全部いる
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1000 },
});

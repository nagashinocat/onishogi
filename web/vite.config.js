import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// .glb / .mp3 を置けないホスト用：dist/models/<key>.glb・dist/audio/<名前>.mp3 を base64 の .txt としても書く
const glbAsText = {
  name: 'glb-as-base64-txt',
  apply: 'build',
  closeBundle() {
    for (const [sub, ext] of [['models', '.glb'], ['audio', '.mp3']]) {
      const dir = join(fileURLToPath(new URL('.', import.meta.url)), 'dist', sub);
      let files = [];
      try { files = readdirSync(dir); } catch { continue; }
      for (const f of files) {
        if (f.endsWith(ext)) writeFileSync(join(dir, `${f}.txt`), readFileSync(join(dir, f)).toString('base64'));
      }
    }
  },
};

export default defineConfig({
  plugins: [glbAsText],
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  server: { host: true, fs: { allow: [repoRoot] } },
  // three.js を含む1つの塊（約1010kB、gzip 295kB。ほとんどが three.js）でよい。分けても最初の画面で全部いる
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1100 },
});

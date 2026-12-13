import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { renderServiceWorker } from './src/pwa/service-worker.ts';

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function workoutPwa(): Plugin {
  return {
    name: 'workout-pwa',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(process.cwd(), 'dist');
      const assets = walk(dist)
        .map((file) => `./${path.relative(dist, file).split(path.sep).join('/')}`)
        .filter((file) => file !== './sw.js');
      const cacheId = Date.now().toString(36);
      fs.writeFileSync(path.join(dist, 'sw.js'), renderServiceWorker(cacheId, ['./', ...assets]), 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [workoutPwa()],
  build: { sourcemap: false },
});

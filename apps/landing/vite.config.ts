import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./src/client'),
  base: '/day34/',
  publicDir: here('./public'),
  build: { outDir: here('./dist/day34'), emptyOutDir: true },
  worker: { format: 'es' },
});

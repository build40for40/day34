import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./src/client'),
  base: '/',
  publicDir: here('./public'),
  build: { outDir: here('./dist'), emptyOutDir: true },
  worker: { format: 'es' },
});

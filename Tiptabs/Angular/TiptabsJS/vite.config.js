import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: '/static/',
  build: { outDir: fileURLToPath(new URL('../../../Tiptabs/static', import.meta.url)), emptyOutDir: false },
});

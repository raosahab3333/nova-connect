import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 8080,
    strictPort: true,
    host: 'localhost',
  },
  preview: {
    port: 8080,
    strictPort: true,
    host: 'localhost',
  },
});

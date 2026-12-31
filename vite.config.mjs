// Vite serves the game during development and builds a copy in dist/ that opens straight from disk.
// Browsers refuse ES modules from file:// addresses, so the build joins them into one plain script.
import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist',
    assetsDir: 'build',
    emptyOutDir: true,
    modulePreload: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1024,
    rolldownOptions: { output: { format: 'iife', inlineDynamicImports: true } }
  },
  server: { open: false },
  test: { include: ['tests/unit/**/*.test.js'], environment: 'node', passWithNoTests: true },
  plugins: [
    {
      name: 'timberline-files',
      apply: 'build',
      // The joined script is a plain one, and pages opened from disk cannot fetch "crossorigin" files.
      transformIndexHtml: {
        order: 'post',
        handler: html => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/ crossorigin(?=[ >])/g, '')
      },
      closeBundle() {
        // Originals in assets/source/ are never shipped.
        cpSync('assets', 'dist/assets', { recursive: true, filter: file => !/(^|[\\/])assets[\\/]source([\\/]|$)/.test(file) });
      }
    }
  ]
});

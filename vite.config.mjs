// Vite serves the game during development and builds a copy in dist/ that opens straight from disk.
// Browsers refuse ES modules from file:// addresses, so the build joins them into one plain script.
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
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
        // Pages opened from disk cannot fetch files, but can run scripts: each model and texture also gets a small
        // script holding its bytes, which timberline-models.js loads when fetch is refused.
        (function wrap(folder) {
          for (const entry of readdirSync(folder, { withFileTypes: true })) {
            const file = join(folder, entry.name);
            if (entry.isDirectory()) wrap(file);
            else if (/\.(glb|ktx2)$/.test(entry.name)) {
              const key = relative('dist', file).split('\\').join('/');
              const bytes = readFileSync(file).toString('base64');
              writeFileSync(file + '.js', `(globalThis.timberlineFiles ??= {})[${JSON.stringify(key)}] = '${bytes}';\n`);
            }
          }
        })('dist/assets');
      }
    }
  ]
});

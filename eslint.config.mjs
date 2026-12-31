// Lint rules for the game, its tools and its tests.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'dist/', 'docs/', 'assets/audio/', 'lib/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_$' }] } },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: { ...globals.browser } },
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] }
  },
  { files: ['**/*.mjs', 'tests/unit/**/*.js'], languageOptions: { sourceType: 'module', globals: { ...globals.node } } },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } } },
  // Tests and tools pass functions into the page, where the game's test hooks exist.
  { files: ['tests/**/*.cjs', 'tools/**/*.cjs'], rules: { 'no-undef': 'off' } }
];

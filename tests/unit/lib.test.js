import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Files copied into lib/ stay identical to the pinned packages they came from.
test('lib/ copies match their packages', () => {
  assert.equal(readFileSync('lib/meshopt-decoder.mjs', 'utf8'), readFileSync('node_modules/meshoptimizer/meshopt_decoder.mjs', 'utf8'));
});

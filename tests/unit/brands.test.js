import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// No real car, team or sponsor names in anything the game ships. Moved from tests/brands.cjs.

test('No real car, team or sponsor names in anything the game ships', () => {
  const walk = folder =>
    readdirSync(folder, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? walk(folder + '/' + f.name) : [folder + '/' + f.name]));
  const files = [...readdirSync('.').filter(f => /\.(js|html|css|md)$/.test(f)), ...walk('assets')];
  const names =
    /hyundai|ioniq|npx1|mobis|toyota|yaris|\bpuma\b|m-sport|\bi20\b|subaru|mercedes|citro|peugeot|audi\b|\blancia|pirelli|michelin|castrol/i;
  for (const file of files) {
    assert(!names.test(file), file);
    if (/\.(js|html|css|md|txt)$/.test(file)) {
      // Sound data is random letters; only the text around it matters.
      const hit = readFileSync(file, 'utf8')
        .replace(/base64,[A-Za-z0-9+/=]+/g, '')
        .match(names);
      assert(!hit, file + ' names ' + hit);
    }
  }
  console.log('PASS no real brand names in ' + files.length + ' files');
});

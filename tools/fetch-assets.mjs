// npm run assets:fetch: downloads the originals listed in assets/source/sources.json and checks their checksums.
// Only public, CC0 downloads are listed there; nothing needs an account.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'source');
const sources = JSON.parse(fs.readFileSync(path.join(root, 'sources.json'), 'utf8'));
let failed = 0;
for (const asset of sources.assets)
  for (const [role, file] of Object.entries(asset.files)) {
    const target = path.join(root, file);
    const url = asset.url?.[role];
    if (fs.existsSync(target) || !url) continue;
    const response = await fetch(url);
    if (!response.ok) {
      console.error(asset.id + ' ' + role + ': ' + response.status + ' from ' + url);
      failed++;
      continue;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const sum = createHash('sha256').update(bytes).digest('hex');
    if (asset.sha256?.[role] && asset.sha256[role] !== sum) {
      console.error(asset.id + ' ' + role + ': checksum differs, not saved');
      failed++;
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
    console.log('fetched ' + file + ' (' + (bytes.length / 1024).toFixed(0) + ' KB)');
  }
process.exitCode = failed ? 1 : 0;

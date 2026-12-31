// npm run assets: makes game-ready files from the originals in assets/source/ (when they are there), then checks
// every shipped asset: its budget, its credit and licence, and that no reference photo is in the project.
// Originals are not committed; `npm run assets:fetch` downloads them. Without them, the shipped files are only checked.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  budgets,
  buildModel,
  compressOnly,
  hash,
  inspectModel,
  ktx2Size,
  overBudget,
  pipelineVersion,
  raceBudgetBytes,
  textureToKTX2
} from './asset-pipeline.mjs';
import { credits } from '../assets/credits.js';
import { bakePerson, retargetClips, rigifyName } from './people.mjs';
import { buildSky } from './sky.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => path.join(root, ...parts);
const problems = [];
const report = [];

// --- Build -----------------------------------------------------------------------------------------
const sources = JSON.parse(fs.readFileSync(at('assets/source/sources.json'), 'utf8'));
// The manifest is a JavaScript module, so the game imports it as plain files and on any web server.
const manifestFile = at('assets/manifest.js');
const manifest = fs.existsSync(manifestFile) ? structuredClone((await import(manifestFile)).manifest) : { version: 1, assets: {} };
let built = 0;
for (const asset of sources.assets) {
  const files = Object.entries(asset.files);
  const present = files.filter(([, file]) => fs.existsSync(at('assets/source', file)));
  if (present.length < files.length) {
    if (!manifest.assets[asset.id]) problems.push(asset.id + ': original missing and never built (run npm run assets:fetch)');
    continue;
  }
  // Settings that change the output (which clips, which bones) count as part of the source.
  // So does the people tool for people and clips, so a change in how they are baked makes them again.
  const tool = ['person', 'clips'].includes(asset.type)
    ? hash(fs.readFileSync(at('tools/people.mjs')))
    : asset.type === 'sky'
      ? hash(fs.readFileSync(at('tools/sky.mjs')))
      : null;
  const settings = Buffer.from(JSON.stringify([asset.clips ?? null, asset.rename ?? null, tool]));
  const sourceHash = hash(Buffer.concat([...present.map(([, file]) => fs.readFileSync(at('assets/source', file))), settings]));
  for (const [role, file] of present) {
    const expected = asset.sha256?.[role];
    if (expected && hash(fs.readFileSync(at('assets/source', file))) !== expected)
      problems.push(asset.id + ': ' + file + ' does not match its checksum');
  }
  const known = manifest.assets[asset.id];
  if (known?.source === sourceHash && known.pipeline === pipelineVersion && known.outputs.every(o => fs.existsSync(at('assets', o.file))))
    continue;
  const outputs = [];
  const original = role => new Uint8Array(fs.readFileSync(at('assets/source', asset.files[role])));
  if (asset.type === 'model' || asset.type === 'person') {
    // A person is baked first: texture colours into its vertices, clothing regions, puffed-out clothes.
    const model = asset.type === 'person' ? await bakePerson(original('model')) : original('model');
    // Hand-made LODs (lod1, lod2 in its files) are used as they are; otherwise the pipeline simplifies.
    const made = [undefined, ...['lod1', 'lod2'].map(role => (asset.files[role] ? original(role) : undefined))];
    const { lods, triangles } = await buildModel(model, asset.kind, made);
    fs.mkdirSync(at('assets/models'), { recursive: true });
    lods.forEach((bytes, lod) => {
      const file = 'models/' + asset.id + (lod ? '-lod' + lod : '') + '.glb';
      fs.writeFileSync(at('assets', file), bytes);
      outputs.push({ file, lod, triangles: triangles[lod], bytes: bytes.length });
    });
  } else if (asset.type === 'clips') {
    // Clips from each library, retargeted onto the skeleton file's bones.
    const libraries = Object.entries(asset.clips).map(([role, clips]) => ({
      bytes: original(role),
      rename: asset.rename?.[role] === 'rigify' ? rigifyName : undefined,
      clips
    }));
    const bytes = await compressOnly(await retargetClips(original('skeleton'), libraries));
    fs.mkdirSync(at('assets/models'), { recursive: true });
    const file = 'models/' + asset.id + '.glb';
    fs.writeFileSync(at('assets', file), bytes);
    outputs.push({ file, lod: 0, triangles: 0, bytes: bytes.length });
  } else if (asset.type === 'texture') {
    fs.mkdirSync(at('assets/textures'), { recursive: true });
    for (const [role, file] of present) {
      const out = await textureToKTX2(new Uint8Array(fs.readFileSync(at('assets/source', file))), {
        size: asset.size ?? budgets[asset.kind].texture,
        normal: role === 'normal'
      });
      const name = 'textures/' + asset.id + '-' + role + '.ktx2';
      fs.writeFileSync(at('assets', name), out.bytes);
      outputs.push({ file: name, role, texture: Math.max(out.width, out.height), bytes: out.bytes.length });
    }
  } else if (asset.type === 'sky') {
    // A sky becomes a stack of blurred environment pictures plus its sun and diffuse light numbers.
    const { bytes, sky } = buildSky(original('hdr'));
    fs.mkdirSync(at('assets/textures'), { recursive: true });
    const name = 'textures/' + asset.id + '.ktx2';
    fs.writeFileSync(at('assets', name), bytes);
    outputs.push({ file: name, role: 'sky', texture: 512, bytes: bytes.length, sky });
  } else {
    problems.push(asset.id + ': no pipeline for type "' + asset.type + '" yet');
    continue;
  }
  // The game loads people and clips through the model library too.
  const type = asset.type === 'texture' || asset.type === 'sky' ? asset.type : 'model';
  manifest.assets[asset.id] = { kind: asset.kind, type, source: sourceHash, pipeline: pipelineVersion, outputs };
  built++;
}
for (const id of Object.keys(manifest.assets)) if (!sources.assets.some(a => a.id === id)) delete manifest.assets[id];
const text =
  '// Made by npm run assets: every game-ready model and texture, its budget kind, its source checksum and its files.\n' +
  'export const manifest = ' +
  JSON.stringify(manifest, null, 2) +
  ';\n';
if (!fs.existsSync(manifestFile) || fs.readFileSync(manifestFile, 'utf8') !== text) fs.writeFileSync(manifestFile, text);

// --- Budgets ---------------------------------------------------------------------------------------
for (const [id, entry] of Object.entries(manifest.assets)) {
  for (const output of entry.outputs) {
    const file = at('assets', output.file);
    if (!fs.existsSync(file)) {
      problems.push(output.file + ' is listed in assets/manifest.js but missing');
      continue;
    }
    const bytes = new Uint8Array(fs.readFileSync(file));
    const seen = output.file.endsWith('.glb') ? await inspectModel(bytes) : { triangles: 0, texture: Math.max(...ktx2Size(bytes)) };
    problems.push(...overBudget({ name: output.file, kind: entry.kind, lod: output.lod ?? 0, ...seen }));
    report.push([id, output.file, seen.triangles, seen.texture]);
  }
}

// --- Credits and licences ----------------------------------------------------------------------------
const shipped = [];
(function walk(folder) {
  for (const entry of fs.readdirSync(at(folder), { withFileTypes: true })) {
    const name = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (name !== 'assets/source') walk(name);
    } else if (entry.name !== '.DS_Store') shipped.push(name.slice('assets/'.length));
  }
})('assets');
const items = credits.flatMap(group => group.items);
const pattern = glob => new RegExp('^' + glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');
const own = new Set(['CREDITS.md', 'credits.js', 'manifest.js', 'audio/sounds.js']);
for (const file of shipped) {
  if (own.has(file) || file.startsWith('licenses/') || items.some(c => c.licenceFile === file)) continue;
  if (!items.some(c => c.files.some(f => pattern(f).test(file)))) problems.push('not credited in assets/credits.js: ' + file);
}
for (const item of items) {
  if (item.licence !== 'Project' && !item.licenceFile) problems.push(item.title + ': no licence file');
  if (item.licenceFile && !fs.existsSync(at('assets', item.licenceFile)))
    problems.push(item.title + ': licence file missing: ' + item.licenceFile);
  if (!item.files.some(f => shipped.some(file => pattern(f).test(file))))
    problems.push(item.title + ': credited but no file ships: ' + item.files.join(', '));
}
for (const asset of sources.assets)
  if (!items.some(c => c.title === asset.credit))
    problems.push(asset.id + ': sources.json names credit "' + asset.credit + '", which is not in assets/credits.js');
const prose = fs.readFileSync(at('assets/CREDITS.md'), 'utf8');
for (const item of items)
  if (item.licence !== 'Project' && !prose.includes(item.title)) problems.push('assets/CREDITS.md does not mention ' + item.title);

// --- Reference photos --------------------------------------------------------------------------------
if (fs.existsSync(at('docs/reference'))) {
  const tracked = execSync('git ls-files docs/reference', { cwd: root }).toString().trim();
  if (tracked) problems.push('reference photos are committed: ' + tracked.split('\n').join(', '));
}

// --- Sizes ----------------------------------------------------------------------------------------
const size = file => fs.statSync(at('assets', file)).size;
const total = shipped.reduce((sum, file) => sum + size(file), 0);
for (const file of shipped.sort()) console.log((size(file) / 1024).toFixed(1).padStart(9) + ' KB  ' + file);
console.log((total / 1024).toFixed(1).padStart(9) + ' KB  in ' + shipped.length + ' shipped files');
if (report.length) {
  console.log('\nModels and textures (triangles, largest texture side):');
  for (const [id, file, tris, tex] of report)
    console.log('  ' + file.padEnd(44) + String(tris || '').padStart(8) + String(tex || '').padStart(7) + '  ' + id);
}
// Every shipped file counts towards one race, so this is the most a race can load.
if (total > raceBudgetBytes)
  problems.push(`shipped assets total ${(total / 1048576).toFixed(1)} MB, over the ${raceBudgetBytes / 1048576} MB race budget`);
if (built) console.log('\nBuilt ' + built + ' asset(s) from assets/source/.');
if (problems.length) {
  console.error('\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Assets: within budget, every file credited, every licence present, no reference photos committed.');

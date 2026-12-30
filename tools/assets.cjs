// npm run assets: every file in assets/ is credited, every credited licence is present,
// reference photos are not in the project, and the asset sizes are listed.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const credits = fs.readFileSync(path.join(root, 'assets/CREDITS.md'), 'utf8');
const files = [];
(function walk(folder) {
  for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
    const name = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) walk(name);
    else if (entry.name !== '.DS_Store') files.push(name);
  }
})('assets');
const problems = [];
// The credits name a file directly, by a wildcard such as barlow-condensed-latin-*.woff2, or by its folder.
const patterns = [...credits.matchAll(/`([^`]+)`/g)].map(m => m[1]);
const named = file => {
  const base = path.posix.basename(file);
  if (file === 'assets/CREDITS.md' || file.startsWith('assets/licenses/')) return true;
  return (
    patterns.some(p => {
      const name = path.posix.basename(p);
      const rule = new RegExp('^' + name.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      return rule.test(base) || file.endsWith(p);
    }) || credits.includes(base)
  );
};
for (const file of files) if (!named(file)) problems.push('not in assets/CREDITS.md: ' + file);
for (const licence of new Set(patterns.filter(p => /licen[cs]e|\.txt$/i.test(p) && !p.endsWith('/')))) {
  const where = [path.join(root, 'assets', licence), path.join(root, 'assets/licenses', path.basename(licence))];
  if (!where.some(fs.existsSync)) problems.push('licence file missing: ' + licence);
}
for (const folder of ['docs/reference'])
  if (fs.existsSync(path.join(root, folder))) {
    const tracked = require('node:child_process')
      .execSync('git ls-files ' + folder, { cwd: root })
      .toString()
      .trim();
    if (tracked) problems.push('reference photos are committed: ' + tracked.split('\n').join(', '));
  }
const total = files.reduce((sum, file) => sum + fs.statSync(path.join(root, file)).size, 0);
for (const file of files.sort()) console.log((fs.statSync(path.join(root, file)).size / 1024).toFixed(1).padStart(9) + ' KB  ' + file);
console.log((total / 1024).toFixed(1).padStart(9) + ' KB  in ' + files.length + ' files');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Assets: every file credited, every licence present, no reference photos committed.');

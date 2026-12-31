// npm run assets:fetch: downloads the originals listed in assets/source/sources.json and checks their checksums.
// Only free downloads under CC0 are listed there, and none needs an account. A file inside a zip names it in
// `extract` (unzipped with the system's unzip); an `itch:` url is a free itch.io download, fetched the way the
// itch.io download page asks for it (`itch:<creator>/<project>#<upload id>`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'source');
const sources = JSON.parse(fs.readFileSync(path.join(root, 'sources.json'), 'utf8'));
const downloads = new Map();

/** A free itch.io download: the download page gives a short-lived link to the file. */
async function itch(spec) {
  const [, creator, project, upload] = spec.match(/^itch:([^/]+)\/([^#]+)#(\d+)$/) ?? [];
  if (!upload) throw new Error('bad itch url ' + spec);
  const page = `https://${creator}.itch.io/${project}`;
  const cookies = new Map();
  const remember = response => {
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
  };
  const cookie = () => [...cookies].map(([k, v]) => k + '=' + v).join('; ');
  const csrf = html => html.match(/name="csrf_token"\s+value="([^"]+)"/)?.[1] ?? html.match(/csrf_token" content="([^"]+)"/)?.[1];
  let response = await fetch(page + '/purchase');
  remember(response);
  let token = csrf(await response.text());
  response = await fetch(page + '/download_url', {
    method: 'POST',
    headers: { cookie: cookie(), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: token ?? '' })
  });
  remember(response);
  const { url: downloadPage } = await response.json();
  if (!downloadPage) throw new Error('itch.io gave no download page for ' + project);
  response = await fetch(downloadPage, { headers: { cookie: cookie() } });
  remember(response);
  token = csrf(await response.text());
  response = await fetch(`${page}/file/${upload}?source=game_download&after_download_lightbox=1&as_props=1`, {
    method: 'POST',
    headers: { cookie: cookie(), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: token ?? '' })
  });
  const answer = await response.json();
  if (!answer.url) throw new Error('itch.io refused ' + project + ': ' + JSON.stringify(answer.errors ?? answer));
  return fetch(answer.url);
}

/** The bytes at a url, downloaded once however many files come from it. */
function download(url) {
  if (!downloads.has(url))
    downloads.set(
      url,
      (async () => {
        const response = url.startsWith('itch:') ? await itch(url) : await fetch(url);
        if (!response.ok) throw new Error(response.status + ' from ' + url);
        return Buffer.from(await response.arrayBuffer());
      })()
    );
  return downloads.get(url);
}

/** One file out of a zip, without running anything from it. */
function unzip(archive, entry) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'timberline-fetch-'));
  try {
    const zip = path.join(folder, 'download.zip');
    fs.writeFileSync(zip, archive);
    // unzip reads [ ] * ? in a name as a pattern; escape them to match the name exactly.
    return execFileSync('unzip', ['-p', zip, entry.replace(/[[\]*?\\]/g, '\\$&')], { maxBuffer: 1 << 30 });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

let failed = 0;
for (const asset of sources.assets)
  for (const [role, file] of Object.entries(asset.files)) {
    const target = path.join(root, file);
    const url = asset.url?.[role];
    if (fs.existsSync(target) || !url) continue;
    try {
      let bytes = await download(url);
      if (asset.extract?.[role]) bytes = unzip(bytes, asset.extract[role]);
      const sum = createHash('sha256').update(bytes).digest('hex');
      if (asset.sha256?.[role] && asset.sha256[role] !== sum) throw new Error('checksum differs, not saved');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
      console.log('fetched ' + file + ' (' + (bytes.length / 1024).toFixed(0) + ' KB)');
    } catch (error) {
      console.error(asset.id + ' ' + role + ': ' + error.message);
      failed++;
    }
  }
process.exitCode = failed ? 1 : 0;

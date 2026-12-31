# Original assets

Originals as they were downloaded or made: never shipped. `sources.json` lists each one: its id, its kind (a budget
in `tools/asset-pipeline.mjs`), its type (`model`, `texture` or `hdri`), its files, where they came from, their
checksums and the credit in `assets/credits.js`. Downloads are not committed; `npm run assets:fetch` gets them again.
Blender files made for this project go in `blender/` and are committed. See `docs/ART.md`.

```json
{
  "id": "packed-snow",
  "kind": "surface",
  "type": "texture",
  "files": { "color": "packed-snow/color.jpg", "normal": "packed-snow/normal.jpg" },
  "url": { "color": "https://…", "normal": "https://…" },
  "sha256": { "color": "…", "normal": "…" },
  "credit": "Snow 02"
}
```

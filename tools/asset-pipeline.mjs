// The asset pipeline behind `npm run assets`: turns originals in assets/source/ into game-ready files, makes the
// LODs, compresses meshes (meshoptimizer) and textures (KTX2), and checks every shipped asset against its budget.
// tools/assets.mjs runs it from the command line; tests/unit/assets.test.js runs it on generated models.
import { createHash } from 'node:crypto';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, prune, simplify, weld, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

/** Triangles for LOD 0, 1 and 2, and the largest texture side, for each kind of asset. */
export const budgets = {
  car: { triangles: [60000, 15000, 4000], texture: 2048 },
  service: { triangles: [30000, 8000, 2000], texture: 2048 },
  person: { triangles: [25000, 6000, 1500], texture: 1024 },
  prop: { triangles: [5000, 1500, 500], texture: 1024 },
  tree: { triangles: [8000, 2500, 600], texture: 1024 },
  surface: { triangles: [0, 0, 0], texture: 2048 },
  sky: { triangles: [0, 0, 0], texture: 2048 },
  // Animation clips with a skeleton and no mesh.
  clips: { triangles: [0, 0, 0], texture: 0 }
};
/** Everything one race may load on the Medium preset. */
export const raceBudgetBytes = 60 * 1024 * 1024;
/** Raised when the pipeline itself changes, so every output is made again. */
export const pipelineVersion = 2;

let io = null;
async function reader() {
  if (io) return io;
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
    'draco3d.decoder': await draco3d.createDecoderModule()
  });
  return io;
}

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');

/** Triangles drawn by a glTF document. */
export function triangles(document) {
  let count = 0;
  for (const mesh of document.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) {
      if (primitive.getMode() !== 4) continue;
      const indices = primitive.getIndices();
      count += (indices ? indices.getCount() : primitive.getAttribute('POSITION').getCount()) / 3;
    }
  return count;
}

/** Decodes a PNG or JPEG into RGBA pixels for the KTX2 encoder. */
const decode = async buffer => {
  const { data, info } = await sharp(Buffer.from(buffer)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

/** The basis encoder prints progress to stdout; keep it out of the pipeline's report. */
async function quietly(work) {
  const write = process.stdout.write;
  process.stdout.write = () => true;
  try {
    return await work();
  } finally {
    process.stdout.write = write;
  }
}

/**
 * Encodes one image as KTX2 with mipmaps, no larger than `size` on its longest side.
 * Colour maps use ETC1S (small); normal maps use UASTC (keeps detail).
 * @param {Uint8Array} image PNG or JPEG bytes
 * @param {{ size: number, normal?: boolean }} options
 */
export async function textureToKTX2(image, { size, normal = false }) {
  const resized = await sharp(Buffer.from(image)).resize(size, size, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const ktx2 = await quietly(() =>
    encodeToKTX2(new Uint8Array(resized), {
      isUASTC: normal,
      isNormalMap: normal,
      isPerceptual: !normal,
      generateMipmap: true,
      qualityLevel: 160,
      compressionLevel: 2,
      needSupercompression: normal,
      imageDecoder: decode
    })
  );
  const { width, height } = await sharp(resized).metadata();
  return { bytes: ktx2, width, height };
}

/**
 * Makes the game-ready model and its LODs from an original .glb.
 * @param {Uint8Array} source
 * @param {keyof typeof budgets} kind
 * @param {(Uint8Array | undefined)[]} [made] LODs the artist made (index 1 and 2), used as they are
 * @returns {Promise<{ lods: Uint8Array[], triangles: number[] }>}
 */
export async function buildModel(source, kind, made = []) {
  const io = await reader();
  const budget = budgets[kind];
  const lods = [],
    counts = [];
  for (let level = 0; level < 3; level++) {
    let document = await read(io, made[level] ?? source);
    await document.transform(dedup(), weld(), prune());
    const full = triangles(document);
    if (made[level]) {
      await finish(document, budget, level);
      counts.push(triangles(document));
      lods.push(await io.writeBinary(document));
      continue;
    }
    // LOD 0 keeps every triangle the artist made; the others aim for the budget's count, accepting more error
    // when small parts (eyes, hair) will not simplify far enough otherwise.
    const target = level === 0 ? full : Math.min(full, budget.triangles[level]);
    for (const error of [0.02, 0.05, 0.1, 0.25]) {
      if (target >= full || triangles(document) <= target) break;
      if (error > 0.02) {
        document = await read(io, source);
        await document.transform(dedup(), weld(), prune());
      }
      await document.transform(simplify({ simplifier: MeshoptSimplifier, ratio: target / full, error }));
    }
    await finish(document, budget, level);
    counts.push(triangles(document));
    lods.push(await io.writeBinary(document));
  }
  return { lods, triangles: counts };
}

/** Textures to KTX2 at the LOD's size, then meshoptimizer compression. */
async function finish(document, budget, level) {
  await document.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: 'png',
      resize: [budget.texture >> level, budget.texture >> level]
    })
  );
  await ktx2Textures(document);
  document.createExtension(EXTMeshoptCompression).setRequired(true);
  await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
}

/** Reads a .glb with the pipeline's quiet logger. */
async function read(io, bytes) {
  const document = await io.readBinary(bytes);
  document.setLogger(new Logger(Logger.Verbosity.WARN));
  return document;
}

/** Compresses a .glb that needs no LODs, such as animation clips. @param {Uint8Array} source */
export async function compressOnly(source) {
  const io = await reader();
  const document = await read(io, source);
  document.createExtension(EXTMeshoptCompression).setRequired(true);
  await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  return io.writeBinary(document);
}

/** Replaces a model's PNG and JPEG textures with KTX2 ones (KHR_texture_basisu). */
async function ktx2Textures(document) {
  const textures = document.getRoot().listTextures();
  if (!textures.length) return;
  const normals = new Set(
    document
      .getRoot()
      .listMaterials()
      .map(m => m.getNormalTexture())
      .filter(Boolean)
  );
  document.createExtension(KHRTextureBasisu).setRequired(true);
  for (const texture of textures) {
    const image = texture.getImage();
    if (!image || texture.getMimeType() === 'image/ktx2') continue;
    const { width } = await sharp(Buffer.from(image)).metadata();
    const { bytes } = await textureToKTX2(image, { size: width, normal: normals.has(texture) });
    texture.setImage(bytes).setMimeType('image/ktx2');
    if (texture.getURI()) texture.setURI(texture.getURI().replace(/\.(png|jpe?g)$/i, '.ktx2'));
  }
}

/**
 * Reads a shipped model's triangle count and largest texture side.
 * @param {Uint8Array} bytes
 */
export async function inspectModel(bytes) {
  const document = await (await reader()).readBinary(bytes);
  let texture = 0;
  for (const t of document.getRoot().listTextures()) {
    const size = t.getSize();
    if (size) texture = Math.max(texture, ...size);
    else if (t.getMimeType() === 'image/ktx2') texture = Math.max(texture, ...ktx2Size(t.getImage()));
  }
  return { triangles: triangles(document), texture };
}

/** Width and height from a KTX2 file's header. */
export function ktx2Size(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [view.getUint32(20, true), view.getUint32(24, true)];
}

/**
 * Checks one shipped asset against the budget for its kind and returns what is wrong, if anything.
 * @param {{ name: string, kind: keyof typeof budgets, lod: number, triangles?: number, texture: number }} asset
 */
export function overBudget({ name, kind, lod, triangles: count = 0, texture }) {
  const budget = budgets[kind];
  if (!budget) return [name + ': unknown kind "' + kind + '"'];
  const problems = [];
  const allowed = budget.triangles[Math.min(lod, 2)];
  if (allowed && count > allowed) problems.push(`${name}: ${count} triangles, budget ${allowed} for ${kind} LOD ${lod}`);
  if (texture > budget.texture) problems.push(`${name}: ${texture} px texture, budget ${budget.texture} for ${kind}`);
  return problems;
}

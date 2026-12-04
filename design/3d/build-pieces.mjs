// Compress the Blender export into public/models/pieces.glb and apply the approved black finish.
// Needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
// Usage: node build-pieces-v2.mjs <pieces-raw.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, quantize, meshopt, reorder, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const [, , input, output] = process.argv;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(input);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];

// Base on y = 0, centred on x/z.
for (const node of scene.listChildren()) {
  const b = getBounds(node); const t = node.getTranslation();
  node.setTranslation([t[0] - (b.min[0] + b.max[0]) / 2, t[1] - b.min[1], t[2] - (b.min[2] + b.max[2]) / 2]);
}
// Black finish (approved 2026-12-04): darker, satin not glossy. Mirrors design/3d/render_set.py.
const specExt = doc.createExtension(KHRMaterialsSpecular);
const remapped = new Set();
for (const m of root.listMaterials()) {
  if (!/black/.test(m.getName())) continue;
  m.setBaseColorFactor([0.45, 0.45, 0.45, 1]);
  m.setExtension('KHR_materials_specular', specExt.createSpecular().setSpecularFactor(0.6));
  const tex = m.getMetallicRoughnessTexture();
  if (tex && !remapped.has(tex)) {
    const png = await sharp(Buffer.from(tex.getImage())).linear([1, 0.6, 1], [0, 0.3 * 255, 0]).png().toBuffer();
    tex.setImage(new Uint8Array(png)).setMimeType('image/png');
    remapped.add(tex);
  }
}
await doc.transform(
  dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
  reorder({ encoder: MeshoptEncoder }), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(output, doc);
const report = scene.listChildren().map((n) => ({
  piece: n.getName(),
  tris: n.getMesh().listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0),
  height: +(getBounds(n).max[1] - getBounds(n).min[1]).toFixed(4),
  material: n.getMesh().listPrimitives()[0].getMaterial()?.getName(),
}));
console.log(JSON.stringify({ materials: root.listMaterials().map((m) => m.getName()), textures: root.listTextures().length, remapped: remapped.size, report }));

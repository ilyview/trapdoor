import type * as T from 'three';

export const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

/** The pieces a 3D board draws from: one shared geometry per piece and one material per colour. */
export interface PieceSet {
  /** Where the pieces came from: the shipped GLB, or the lathe fallback when it failed to load. */
  source: 'glb' | 'lathe';
  /** A new piece standing on y = 0, centred on x/z and facing the other side. Shares geometry and material. */
  create(code: string): T.Object3D;
  /** Footprint radius (metres), for its contact shadow. */
  radius(code: string): number;
  /** Height (metres). */
  height(code: string): number;
  dispose(): void;
}

export interface PieceColours {
  white: T.Color;
  black: T.Color;
}

export interface LoadPiecesOptions {
  /** The GLB to load (default: the shipped `models/pieces.glb`). */
  url?: string;
  /** Lathe fallback colours (the GLB brings its own materials). */
  colours: PieceColours;
  /** Loads the GLB's scene (injected by tests). */
  load?: (url: string) => Promise<T.Object3D>;
}

export function piecesUrl(): string {
  return `${import.meta.env.BASE_URL}models/pieces.glb`;
}

/** The source set's knights look towards their own side: turn both sides round to face the other. */
const FACING = { w: Math.PI, b: Math.PI };

async function loadGlb(url: string): Promise<T.Object3D> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  return gltf.scene;
}

/** Every geometry, material and texture under `root`, disposed once each. */
export function disposeTree(root: T.Object3D): void {
  const seen = new Set<{ dispose(): void }>();
  root.traverse((o) => {
    const mesh = o as T.Mesh;
    if (mesh.geometry) seen.add(mesh.geometry);
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      seen.add(m);
      for (const v of Object.values(m)) if (v && (v as T.Texture).isTexture) seen.add(v as T.Texture);
    }
  });
  for (const d of seen) d.dispose();
}

/**
 * Load the piece set. If the GLB cannot be loaded (network, decoder, a missing node),
 * the simple lathe pieces stand in; this never rejects for a GLB failure.
 */
export async function loadPieces(opts: LoadPiecesOptions): Promise<PieceSet> {
  const THREE = await import('three');
  try {
    const scene = await (opts.load ?? loadGlb)(opts.url ?? piecesUrl());
    return fromScene(THREE, scene);
  } catch (err) {
    console.warn('3D pieces: the GLB did not load, using simple pieces instead.', err);
    const { createLathePieces } = await import('./lathe-fallback');
    return createLathePieces(opts.colours);
  }
}

function fromScene(THREE: typeof T, scene: T.Object3D): PieceSet {
  const protos = new Map<string, T.Object3D>();
  const sizes = new Map<string, { radius: number; height: number }>();
  for (const code of PIECE_CODES) {
    const node = scene.getObjectByName(code);
    if (!node) throw new Error(`pieces.glb has no node "${code}"`);
    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    const size = box.getSize(new THREE.Vector3());
    sizes.set(code, { radius: Math.max(size.x, size.z) / 2, height: size.y });
    protos.set(code, node);
  }
  return {
    source: 'glb',
    create(code) {
      const proto = protos.get(code);
      if (!proto) throw new Error(`Unknown piece "${code}"`);
      const g = new THREE.Group();
      const m = proto.clone();
      m.rotation.y = FACING[code[0] as 'w' | 'b'];
      g.add(m);
      g.name = code;
      return g;
    },
    radius: (code) => sizes.get(code)?.radius ?? 0.018,
    height: (code) => sizes.get(code)?.height ?? 0.06,
    dispose: () => disposeTree(scene),
  };
}

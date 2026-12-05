import type * as T from 'three';
import type { PieceColours, PieceSet } from './pieces';

/**
 * Simple stand-in pieces for when pieces.glb cannot be loaded: turned (lathe) profiles
 * per piece type and an extruded head for the knight, at the source set's scale (a
 * 0.05788 m square, a 0.095 m king). Two materials, one per colour, shared by all.
 */

type Profile = [number, number][];

/** An arc of points (r, y) round a centre, from angle a0 to a1 (degrees, 0 = outwards, 90 = up). */
function arc(cy: number, rx: number, ry: number, a0: number, a1: number, steps = 8): Profile {
  const out: Profile = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    out.push([Math.max(0, rx * Math.cos(a)), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** A foot shared by every piece: a wide plinth, a bead, a waist. */
const foot = (r: number): Profile => [
  [0, 0],
  [r, 0],
  [r * 1.02, 0.003],
  [r * 0.95, 0.006],
  [r * 0.82, 0.0075],
  [r * 0.8, 0.0105],
  [r * 0.62, 0.0135],
];

export const PROFILES: Record<'p' | 'r' | 'b' | 'q' | 'k', Profile> = {
  p: [...foot(0.0165), [0.0072, 0.022], [0.006, 0.031], [0.0098, 0.0335], [0.0098, 0.0355], [0.006, 0.0375], ...arc(0.0455, 0.0085, 0.0085, -60, 90)],
  r: [...foot(0.0192), [0.0108, 0.04], [0.0138, 0.046], [0.0142, 0.061], [0.0102, 0.061], [0.0102, 0.056], [0, 0.056]],
  b: [
    ...foot(0.0172),
    [0.0066, 0.045],
    [0.0106, 0.049],
    [0.0106, 0.051],
    [0.0066, 0.053],
    ...arc(0.066, 0.0095, 0.0145, -55, 72),
    [0.0024, 0.0805],
    ...arc(0.0834, 0.0029, 0.0029, -70, 90, 6),
  ],
  q: [
    ...foot(0.019),
    [0.0076, 0.055],
    [0.0128, 0.06],
    [0.0128, 0.0625],
    [0.0082, 0.0645],
    [0.0108, 0.078],
    [0.0118, 0.0815],
    [0.0088, 0.0825],
    [0.0052, 0.0835],
    ...arc(0.087, 0.0042, 0.0042, -50, 90, 6),
  ],
  k: [
    ...foot(0.0195),
    [0.0078, 0.058],
    [0.013, 0.063],
    [0.013, 0.0655],
    [0.0084, 0.0675],
    [0.0106, 0.0785],
    [0.0108, 0.081],
    [0.0, 0.0815],
  ],
};

/** The knight's head in side view (x forwards, y up), metres. */
export const KNIGHT_HEAD: Profile = [
  [-0.012, 0.012],
  [0.011, 0.012],
  [0.008, 0.028],
  [0.006, 0.04],
  [0.016, 0.046],
  [0.0195, 0.052],
  [0.0155, 0.058],
  [0.006, 0.066],
  [0.002, 0.075],
  [-0.002, 0.069],
  [-0.008, 0.064],
  [-0.013, 0.05],
  [-0.015, 0.035],
  [-0.014, 0.022],
];

const HEIGHTS: Record<string, number> = { p: 0.0545, r: 0.061, n: 0.075, b: 0.0863, q: 0.0912, k: 0.095 };
const RADII: Record<string, number> = { p: 0.0165, r: 0.0192, n: 0.019, b: 0.0172, q: 0.019, k: 0.0195 };

export async function createLathePieces(colours: PieceColours): Promise<PieceSet> {
  const THREE = await import('three');
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => {
    owned.push(x);
    return x;
  };

  const materials = {
    w: own(new THREE.MeshStandardMaterial({ color: colours.white, roughness: 0.38, metalness: 0 })),
    b: own(new THREE.MeshStandardMaterial({ color: colours.black, roughness: 0.55, metalness: 0 })),
  };

  const lathe = (p: Profile) => own(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 40));
  const parts: Record<string, T.BufferGeometry[]> = {
    p: [lathe(PROFILES.p)],
    r: [lathe(PROFILES.r)],
    b: [lathe(PROFILES.b)],
    q: [lathe(PROFILES.q)],
  };

  // King: the turned body and a cross on top.
  const upright = own(new THREE.BoxGeometry(0.0042, 0.0135, 0.0042));
  upright.translate(0, 0.0882, 0);
  const bar = own(new THREE.BoxGeometry(0.0115, 0.0038, 0.0042));
  bar.translate(0, 0.0895, 0);
  parts.k = [lathe(PROFILES.k), upright, bar];

  // Knight: the foot, turned, and an extruded head facing +x.
  const shape = new THREE.Shape(KNIGHT_HEAD.map(([x, y]) => new THREE.Vector2(x, y)));
  const head = own(
    new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 2 }),
  );
  head.translate(0, 0, -0.006);
  // Face the other side: +x turned to -z (White), and Black turned round below.
  head.rotateY(Math.PI / 2);
  parts.n = [lathe(foot(0.019)), head];

  return {
    source: 'lathe',
    create(code) {
      const type = code[1]?.toLowerCase();
      const colour = code[0] as 'w' | 'b';
      const geos = parts[type];
      if (!geos || !materials[colour]) throw new Error(`Unknown piece "${code}"`);
      const g = new THREE.Group();
      for (const geo of geos) g.add(new THREE.Mesh(geo, materials[colour]));
      if (colour === 'b') g.rotation.y = Math.PI;
      g.name = code;
      return g;
    },
    radius: (code) => RADII[code[1]?.toLowerCase()] ?? 0.018,
    height: (code) => HEIGHTS[code[1]?.toLowerCase()] ?? 0.06,
    dispose() {
      for (const d of owned) d.dispose();
      owned.length = 0;
    },
  };
}

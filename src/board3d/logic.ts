/**
 * The 3D board's pure parts: board geometry in world units, move diffs, easing and the
 * camera framing. No three.js here, so all of it is unit-tested without a GPU.
 *
 * World: y up, metres, the board's top at y = 0 and its centre at the origin. White's
 * side is +z, the a-file is -x (so from White's chair a1 is near-left, as on a real
 * board). Orientation never moves the board, only the camera and the light rig.
 */
import type { CameraPreset } from '../board/types';
import type { Side } from '../data/types';

/** Square size of the source set (Poly Haven chess_set), metres. */
export const SQUARE = 0.05788;
/** Half the playing area. */
export const HALF = 4 * SQUARE;
/** The dark frame around the squares. */
export const FRAME = 0.015;
/** Tallest piece (the king), metres. */
export const PIECE_TOP = 0.095;

const FILES = 'abcdefgh';

export interface XZ {
  x: number;
  z: number;
}

export type Vec3 = [number, number, number];

/** Centre of a square on the board plane. */
export function squareCentre(sq: string): XZ {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return { x: (f - 3.5) * SQUARE, z: (3.5 - r) * SQUARE };
}

/** Square under a point of the board plane, or null off the board. */
export function squareFromPoint(x: number, z: number): string | null {
  const f = Math.floor(x / SQUARE + 4);
  const r = Math.floor(4 - z / SQUARE);
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}`;
}

/** Distance between two squares, in squares. */
export function squareDistance(a: string, b: string): number {
  const p = squareCentre(a);
  const q = squareCentre(b);
  return Math.hypot(p.x - q.x, p.z - q.z) / SQUARE;
}

/** Move arcs last 220–320 ms: one square is quickest, a full-board slide slowest. */
export function arcMs(from: string, to: string): number {
  const d = squareDistance(from, to);
  return Math.round(220 + 100 * Math.min(1, Math.max(0, (d - 1) / 6)));
}

/** Peak height of a move's arc: a hop for a pawn, higher for long moves and knights. */
export function arcHeight(from: string, to: string, knight: boolean): number {
  const d = squareDistance(from, to);
  return SQUARE * (knight ? 0.9 : 0.35 + 0.08 * Math.min(d, 7));
}

export interface PlacementDiff {
  slides: { from: string; to: string; code: string }[];
  removed: { sq: string; code: string }[];
  added: { sq: string; code: string }[];
}

/**
 * What changes between two placements. A piece that vanished from one square and the
 * same piece that appeared on another slide (nearest first, as on the 2D board);
 * anything else is removed (captured) or added (promoted, or a jump between positions).
 */
export function diffPlacement(prev: Map<string, string>, next: Map<string, string>): PlacementDiff {
  const gone: [string, string][] = [];
  const came: [string, string][] = [];
  for (const [sq, code] of prev) if (next.get(sq) !== code) gone.push([sq, code]);
  for (const [sq, code] of next) if (prev.get(sq) !== code) came.push([sq, code]);
  const free = new Set(gone.map(([sq]) => sq));
  const slides: PlacementDiff['slides'] = [];
  const added: PlacementDiff['added'] = [];
  for (const [sq, code] of came) {
    let best: string | null = null;
    for (const [from, c] of gone) {
      if (c !== code || !free.has(from)) continue;
      if (best === null || squareDistance(from, sq) < squareDistance(best, sq)) best = from;
    }
    if (best !== null) {
      free.delete(best);
      slides.push({ from: best, to: sq, code });
    } else {
      added.push({ sq, code });
    }
  }
  const removed = gone.filter(([sq]) => free.has(sq)).map(([sq, code]) => ({ sq, code }));
  return { slides, removed, added };
}

// ---------- easing ----------

export type Ease = (t: number) => number;

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of linear progress (Newton + bisection). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  const dx = (t: number) => 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      const next = t - (bx(t) - x) / d;
      if (next < 0 || next > 1) break;
      t = next;
    }
    if (Math.abs(bx(t) - x) > 1e-4) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 30; i++) {
        t = (lo + hi) / 2;
        if (bx(t) < x) lo = t;
        else hi = t;
      }
    }
    return by(t);
  };
}

/** Parse "cubic-bezier(a, b, c, d)"; null for anything else. */
export function parseCubicBezier(css: string): Ease | null {
  const m = /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(css);
  if (!m) return null;
  const [a, b, c, d] = m.slice(1).map(Number);
  return [a, b, c, d].every(Number.isFinite) ? cubicBezier(a, b, c, d) : null;
}

export const easeInOutCubic: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// ---------- colours ----------

export interface Rgba {
  /** sRGB channels 0..1. */
  r: number;
  g: number;
  b: number;
  a: number;
}

/** "#rgb", "#rrggbb" or "rgb(a)(…)" (the forms tokens.css uses). Null if unreadable. */
export function parseCssColor(css: string): Rgba | null {
  const s = css.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    const n = parseInt(h, 16);
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (m) {
    const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : Number(m[4]);
    return { r: Number(m[1]) / 255, g: Number(m[2]) / 255, b: Number(m[3]) / 255, a: alpha };
  }
  return null;
}

// ---------- camera ----------

export interface Pose {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
}

export interface Shot {
  /** Degrees round the board from the player's side (positive: towards the player's right). */
  yaw: number;
  /** Degrees above the horizon. */
  pitch: number;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Keep this fraction of the frame free on each side. */
  margin: number;
}

/**
 * The presets. Overview: the Blender "cam_set" three-quarter view, raised enough that
 * every square stays tappable on a phone. Follow: closer and a little lower, from just
 * off the player's right. Punchline: the "cam_knight" hero angle, low and long-lensed.
 */
export const SHOTS: Record<CameraPreset, Shot> = {
  overview: { yaw: 0, pitch: 54, fov: 30, margin: 0.035 },
  follow: { yaw: 14, pitch: 40, fov: 30, margin: 0.06 },
  punchline: { yaw: 34, pitch: 19, fov: 26, margin: 0.08 },
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Unit view direction for a shot from `side`'s chair. */
export function viewDirection(yawDeg: number, pitchDeg: number, side: Side): Vec3 {
  const yaw = (yawDeg * Math.PI) / 180 + (side === 'black' ? Math.PI : 0);
  const p = (pitchDeg * Math.PI) / 180;
  return [-Math.sin(yaw) * Math.cos(p), -Math.sin(p), -Math.cos(yaw) * Math.cos(p)];
}

/**
 * The closest camera, looking along `forward`, that keeps every point inside the frame
 * (less the margin), centred on them. With a fixed direction the frustum test is linear
 * in the camera position, so the tightest fit has a closed form.
 */
export function fitPose(forward: Vec3, fovDeg: number, aspect: number, points: Vec3[], margin: number): Pose {
  const f = norm(forward);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const ty = Math.tan((fovDeg * Math.PI) / 360) * (1 - margin);
  const tx = Math.tan((fovDeg * Math.PI) / 360) * Math.max(0.05, aspect) * (1 - margin);
  let lx = -Infinity;
  let ux = Infinity;
  let ly = -Infinity;
  let uy = Infinity;
  for (const p of points) {
    const pr = dot(p, r);
    const pu = dot(p, u);
    const pf = dot(p, f);
    lx = Math.max(lx, pr - tx * pf);
    ux = Math.min(ux, pr + tx * pf);
    ly = Math.max(ly, pu - ty * pf);
    uy = Math.min(uy, pu + ty * pf);
  }
  const c = Math.min((ux - lx) / (2 * tx), (uy - ly) / (2 * ty));
  const a = (lx + ux) / 2;
  const b = (ly + uy) / 2;
  const position: Vec3 = [0, 1, 2].map((i) => a * r[i] + b * u[i] + c * f[i]) as Vec3;
  // Aim at the point of the view axis nearest the framed points' centre (what a tween
  // between two poses should swing round).
  const mid: Vec3 = [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length) as Vec3;
  const t = Math.max(0.01, dot([mid[0] - position[0], mid[1] - position[1], mid[2] - position[2]], f));
  const target: Vec3 = [position[0] + f[0] * t, position[1] + f[1] * t, position[2] + f[2] * t];
  return { position, target, fov: fovDeg };
}

/** The corners of a box of squares (inclusive), at the board and at `height`. */
function boxPoints(x0: number, x1: number, z0: number, z1: number, height: number): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, height]) out.push([x, y, z]);
  return out;
}

/** Points a preset must keep in frame. */
export function shotPoints(preset: CameraPreset, lastMove: [string, string] | null): Vec3[] {
  if (preset === 'overview' || !lastMove) {
    const e = HALF + FRAME;
    // The board with its frame, and the far rank's pieces standing on it.
    return [...boxPoints(-e, e, -e, e, 0), ...boxPoints(-HALF, HALF, -HALF, HALF, PIECE_TOP)];
  }
  if (preset === 'follow') {
    const a = squareCentre(lastMove[0]);
    const b = squareCentre(lastMove[1]);
    const pad = 1.6 * SQUARE;
    return boxPoints(Math.min(a.x, b.x) - pad, Math.max(a.x, b.x) + pad, Math.min(a.z, b.z) - pad, Math.max(a.z, b.z) + pad, PIECE_TOP);
  }
  const t = squareCentre(lastMove[1]);
  const pad = 0.9 * SQUARE;
  return boxPoints(t.x - pad, t.x + pad, t.z - pad, t.z + pad, PIECE_TOP);
}

/** Where a preset puts the camera for this side, viewport aspect and last move. */
export function presetPose(preset: CameraPreset, side: Side, aspect: number, lastMove: [string, string] | null): Pose {
  const shot = SHOTS[lastMove || preset === 'overview' ? preset : 'overview'];
  const forward = viewDirection(shot.yaw, shot.pitch, side);
  return fitPose(forward, shot.fov, aspect, shotPoints(preset, lastMove), shot.margin);
}

/** Pose part-way between two poses. */
export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  const mix = (p: Vec3, q: Vec3): Vec3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  return { position: mix(a.position, b.position), target: mix(a.target, b.target), fov: a.fov + (b.fov - a.fov) * k };
}

/** Project a world point with a pose: normalised device coordinates (-1..1, y up). */
export function projectPoint(pose: Pose, aspect: number, p: Vec3): { x: number; y: number; depth: number } {
  const f = norm([pose.target[0] - pose.position[0], pose.target[1] - pose.position[1], pose.target[2] - pose.position[2]]);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const v: Vec3 = [p[0] - pose.position[0], p[1] - pose.position[1], p[2] - pose.position[2]];
  const depth = dot(v, f);
  const t = Math.tan((pose.fov * Math.PI) / 360);
  return { x: dot(v, r) / (depth * t * aspect), y: dot(v, u) / (depth * t), depth };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

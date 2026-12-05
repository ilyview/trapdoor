import { Chess } from 'chess.js';
import type * as T from 'three';
import { squareAtCell, squareXY, FILES } from '../board/geometry';
import { describePiece, isOwn, legalFrom, placement, resolveTarget } from '../board/moves';
import { openPromotion, type PromotionChooser } from '../board/promotion';
import { pieceUrl } from '../board/svg-board';
import type { BoardView, CameraApi, CameraPreset, HighlightTone, Uci } from '../board/types';
import type { Arrow, Side } from '../data/types';
import {
  arcHeight,
  arcMs,
  cubicBezier,
  diffPlacement,
  easeInOutCubic,
  FRAME,
  HALF,
  lerpPose,
  parseCssColor,
  parseCubicBezier,
  prefersReducedMotion,
  presetPose,
  squareCentre,
  squareFromPoint,
  SQUARE,
  type Ease,
  type Pose,
  type Rgba,
} from './logic';
import { loadPieces, PIECE_CODES, type PieceSet } from './pieces';
import './three-board.css';

export { playSequence, type SequencePath, type SequenceOptions } from './sequence';

export interface ThreeBoardView extends BoardView {
  camera: CameraApi;
  /**
   * Colour of the hint's light and ring: gold (Drill's hint), or trap red (the Gambit
   * Room's punchline, where the beam falls on the square that springs the trap).
   */
  setAccent(tone: 'gold' | 'trap'): void;
  /** 'glb' normally; 'lathe' when the model failed to load and the simple pieces stand in. */
  readonly pieceSource: 'glb' | 'lathe';
}

/** Test hook (dev builds, or any build opened with `?e2e`). */
export interface ThreeBoardHook {
  /** Client coordinates to tap a square: a piece's body if one stands there, else the square's centre. */
  squareToClient(sq: string): { x: number; y: number };
  pieceSource: 'glb' | 'lathe';
}

declare global {
  interface Window {
    __trapdoor3d?: ThreeBoardHook;
  }
}

const DRAG_THRESHOLD_PX = 4;
const FLASH_MS: Record<'error' | 'ok', number> = { error: 400, ok: 560 };
const SPOT_MS = 420;
const LIFT = 0.022;
/** How far the lights fall when the hint turns them out (the 2D vignette's 55%, a touch deeper on a lit stage). */
const LIGHTS_OUT = 0.86;
/** Arrow geometry in squares (as the 2D board). */
const ARROW = { width: 0.133, headLen: 0.53, headHalf: 0.27, dash: 0.2, gap: 0.18 };
/** Lights, after design/3d/render_set.py (Blender: x, y, z -> three: -x, z, y, so its camera sits on +z). */
const LIGHTS = {
  key: { at: [0.45, 0.75, 0.55] as const, intensity: 2.4 },
  fill: { at: [-0.6, 0.35, 0.35] as const, intensity: 0.5 },
  rim: { at: [-0.2, 0.45, -0.7] as const, intensity: 2.0 },
  hemi: 0.15,
  env: 0.22,
  hint: 6,
};
const GREY: Rgba = { r: 0.5, g: 0.5, b: 0.5, a: 1 };

interface Tween {
  t0: number;
  ms: number;
  step(k: number): void;
  done?(): void;
}

interface Holder {
  obj: T.Group;
  blob: T.Mesh;
  blobScale: number;
  code: string;
  sq: string | null;
  /** The tween moving it now, if any (a new one replaces it). */
  motion: Tween | null;
}

interface DragState {
  from: string;
  pointerId: number;
  x0: number;
  y0: number;
  active: boolean;
  wasSelected: boolean;
  holder: Holder | null;
  hover: string | null;
}

/**
 * The 3D board: the Poly Haven set on a Limelight board under warm studio light. Same
 * contract as the 2D board (see BoardView): input is off until setInteractive(true), a
 * legal move is shown optimistically and emitted, and the board then ignores input until
 * the caller answers with setPosition(). Renders on demand only (after a change and while
 * something moves). Rejects if WebGL or three.js cannot start; a missing model only
 * swaps in simple lathe pieces.
 */
/**
 * Give the main thread back between the heavy setup steps (GLB parse, environment and
 * materials, shader compile), so loading the 3D board is a few short tasks instead of
 * one long one. The board is still out of sight behind the loading pill.
 */
function yieldToMain(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === 'function') return s.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function createThreeBoard(host: HTMLElement): Promise<ThreeBoardView> {
  const THREE = await import('three');
  const [{ RoomEnvironment }, { RoundedBoxGeometry }] = await Promise.all([
    import('three/examples/jsm/environments/RoomEnvironment.js'),
    import('three/examples/jsm/geometries/RoundedBoxGeometry.js'),
  ]);

  // ---------- DOM ----------
  const root = document.createElement('div');
  root.className = 'tb3-board';
  const surface = document.createElement('div');
  surface.className = 'tb3-surface';
  surface.tabIndex = 0;
  surface.setAttribute('role', 'application');
  surface.setAttribute('aria-roledescription', '3D chess board');
  surface.setAttribute('aria-label', 'Chess board. Arrow keys move, Enter picks up and places a piece.');
  const live = document.createElement('div');
  live.className = 'tb3-live';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  root.append(surface, live);
  host.append(root);

  let renderer: T.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    root.remove();
    throw err;
  }
  const canvas = renderer.domElement;
  canvas.className = 'tb3-canvas';
  surface.append(canvas);

  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const tone = (name: string): { color: T.Color; alpha: number } => {
    const c = parseCssColor(token(name)) ?? GREY;
    return { color: new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace), alpha: c.a };
  };
  const C = {
    light: tone('--color-board-light'),
    dark: tone('--color-board-dark'),
    frame: tone('--color-board-frame'),
    stage: tone('--color-stage-0'),
    ivory: tone('--color-text-primary'),
    ebony: tone('--color-stage-2'),
    warm: tone('--color-annotation'),
    gold: tone('--color-accent-gold'),
    spot: tone('--color-board-spotlight'),
    trap: tone('--color-trap-fill'),
    threat: tone('--color-trap-text'),
    focus: tone('--color-focus'),
  };
  const pieceEase: Ease = parseCubicBezier(token('--motion-piece-ease')) ?? cubicBezier(0.2, 0.8, 0.2, 1);
  const spotEase: Ease = parseCubicBezier(token('--motion-spotlight-ease')) ?? cubicBezier(0.2, 0, 0, 1);

  let pieceSet: PieceSet;
  try {
    pieceSet = await loadPieces({ colours: { white: C.ivory.color, black: C.ebony.color } });
  } catch (err) {
    renderer.dispose();
    root.remove();
    throw err;
  }
  await yieldToMain();

  // Everything this board creates, disposed on destroy.
  const owned = new Set<{ dispose(): void }>();
  const own = <X extends { dispose(): void }>(x: X): X => {
    owned.add(x);
    return x;
  };

  // ---------- renderer, scene, camera ----------
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(C.stage.color, 0);

  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = own(pmrem.fromScene(room, 0.04).texture);
  pmrem.dispose();
  room.dispose();
  scene.environment = envTexture;
  scene.environmentIntensity = LIGHTS.env;
  await yieldToMain();

  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 6);

  // Lights ride a rig that turns with the board's orientation, so Black sees the same studio.
  const rig = new THREE.Group();
  scene.add(rig);
  const hemi = new THREE.HemisphereLight(C.warm.color, C.stage.color, LIGHTS.hemi);
  const key = new THREE.DirectionalLight(C.warm.color, LIGHTS.key.intensity);
  key.position.set(...LIGHTS.key.at);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.0015;
  const sc = key.shadow.camera;
  sc.left = -0.32;
  sc.right = 0.32;
  sc.top = 0.32;
  sc.bottom = -0.32;
  sc.near = 0.3;
  sc.far = 2;
  const fill = new THREE.DirectionalLight(new THREE.Color(1, 1, 1), LIGHTS.fill.intensity);
  fill.position.set(...LIGHTS.fill.at);
  const rim = new THREE.DirectionalLight(C.warm.color, LIGHTS.rim.intensity);
  rim.position.set(...LIGHTS.rim.at);
  rig.add(hemi, key, key.target, fill, rim);

  // The hint's beam: a soft warm spot that comes up as the other lights go out.
  const beam = new THREE.SpotLight(C.warm.color, 0, 0, 0.16, 0.7, 0);
  beam.position.set(0, 0.6, 0);
  scene.add(beam, beam.target);

  // ---------- board ----------
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = boardCanvas.height = 1024;
  const boardTexture = own(new THREE.CanvasTexture(boardCanvas));
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const boardTop = new THREE.Mesh(
    own(new THREE.PlaneGeometry(8 * SQUARE, 8 * SQUARE)),
    own(new THREE.MeshStandardMaterial({ map: boardTexture, roughness: 0.85, metalness: 0 })),
  );
  boardTop.rotation.x = -Math.PI / 2;
  boardTop.receiveShadow = true;
  const slab = new THREE.Mesh(
    own(new THREE.BoxGeometry(8 * SQUARE, 0.006, 8 * SQUARE)),
    own(new THREE.MeshStandardMaterial({ color: C.dark.color, roughness: 0.75 })),
  );
  slab.position.y = -0.0031;
  const frameMesh = new THREE.Mesh(
    own(new RoundedBoxGeometry(8 * SQUARE + 2 * FRAME, 0.02, 8 * SQUARE + 2 * FRAME, 4, 0.006)),
    own(new THREE.MeshStandardMaterial({ color: C.frame.color, roughness: 0.55 })),
  );
  frameMesh.position.y = -0.0125;
  frameMesh.receiveShadow = true;

  /** A disc fading out from the centre, for alpha maps (three reads their green channel). */
  function radialTexture(inner: number, power: number): T.DataTexture {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
        const a = d <= inner ? 1 : Math.max(0, 1 - (d - inner) / (1 - inner)) ** power;
        const i = (y * n + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = Math.round(a * 255);
        data[i + 3] = 255;
      }
    }
    const t = own(new THREE.DataTexture(data, n, n));
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }

  // The board's long soft shadow into the stage (the 2D frame's 0 50px 100px drop).
  const floor = new THREE.Mesh(
    own(new THREE.PlaneGeometry(1, 1)),
    own(
      new THREE.MeshBasicMaterial({
        color: C.stage.color,
        alphaMap: radialTexture(0.35, 1.6),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.03, 0.03);
  floor.scale.set(2.9 * HALF, 2.9 * HALF, 1);
  floor.renderOrder = -1;

  scene.add(floor, frameMesh, slab, boardTop);

  // ---------- overlays ----------
  const flat = (geo: T.BufferGeometry) => {
    geo.rotateX(-Math.PI / 2);
    return own(geo);
  };
  const basic = (c: { color: T.Color }, opacity: number) =>
    own(
      new THREE.MeshBasicMaterial({
        color: c.color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
  const squareGeo = flat(new THREE.PlaneGeometry(SQUARE, SQUARE));

  function roundedRect(w: number, r: number): T.Shape {
    const s = new THREE.Shape();
    const h = w / 2;
    s.moveTo(-h + r, -h);
    s.lineTo(h - r, -h);
    s.quadraticCurveTo(h, -h, h, -h + r);
    s.lineTo(h, h - r);
    s.quadraticCurveTo(h, h, h - r, h);
    s.lineTo(-h + r, h);
    s.quadraticCurveTo(-h, h, -h, h - r);
    s.lineTo(-h, -h + r);
    s.quadraticCurveTo(-h, -h, -h + r, -h);
    return s;
  }
  /** A rounded-square outline, sizes in squares. */
  function outline(w: number, r: number, t: number): T.BufferGeometry {
    const s = roundedRect(w * SQUARE, r * SQUARE);
    s.holes.push(roundedRect((w - 2 * t) * SQUARE, Math.max(0.001, (r - t) * SQUARE)));
    return flat(new THREE.ShapeGeometry(s, 6));
  }
  const overlays = new THREE.Group();
  overlays.position.y = 0.0008;
  scene.add(overlays);

  const mat = {
    tint: basic(C.spot, Math.min(0.5, C.spot.alpha * 1.15)),
    sel: basic(C.gold, 0.26),
    hover: basic(C.warm, 0.18),
    target: basic(C.warm, 0.55),
    capture: basic(C.warm, 0.6),
    ring: basic(C.gold, 0),
    ringGlow: basic(C.gold, 0),
    /** The punchline square's red wash (Gambit Room accent only). */
    trapWash: basic(C.trap, 0),
    cursor: basic(C.focus, 0.95),
    arrow: basic(C.warm, 0.93),
    threat: basic(C.threat, 0.93),
    plan: basic(C.warm, 0.75),
  };
  for (const m of [mat.arrow, mat.threat, mat.plan]) m.side = THREE.DoubleSide;
  const tints = [0, 1].map(() => {
    const m = new THREE.Mesh(squareGeo, mat.tint);
    m.visible = false;
    m.renderOrder = 1;
    overlays.add(m);
    return m;
  });
  const selMesh = new THREE.Mesh(squareGeo, mat.sel);
  const hoverMesh = new THREE.Mesh(squareGeo, mat.hover);
  selMesh.visible = hoverMesh.visible = false;
  selMesh.renderOrder = hoverMesh.renderOrder = 1;
  const dotGeo = flat(new THREE.CircleGeometry(0.14 * SQUARE, 24));
  const capGeo = flat(new THREE.RingGeometry(0.395 * SQUARE, 0.465 * SQUARE, 40));
  const targets = new THREE.Group();
  const ring = new THREE.Group();
  const trapWash = new THREE.Mesh(squareGeo, mat.trapWash);
  ring.add(trapWash, new THREE.Mesh(outline(0.96, 0.08, 0.06), mat.ringGlow), new THREE.Mesh(outline(0.92, 0.07, 0.045), mat.ring));
  ring.visible = false;
  const cursorMesh = new THREE.Mesh(outline(0.93, 0.06, 0.06), mat.cursor);
  const flashLine = outline(0.92, 0.07, 0.06);
  cursorMesh.visible = false;
  const arrowsGroup = new THREE.Group();
  arrowsGroup.position.y = 0.0004;
  overlays.add(selMesh, hoverMesh, targets, ring, cursorMesh, arrowsGroup);
  for (const o of [targets, ring, cursorMesh, arrowsGroup]) o.renderOrder = 3;

  // ---------- pieces ----------
  const piecesGroup = new THREE.Group();
  scene.add(piecesGroup);
  const blobGeo = flat(new THREE.PlaneGeometry(1, 1));
  const blobMat = own(
    new THREE.MeshBasicMaterial({
      color: C.stage.color,
      alphaMap: radialTexture(0.12, 1.4),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // ---------- state ----------
  let orientation: Side = 'white';
  let chess: Chess | null = null;
  let display = new Map<string, string>();
  const holders = new Map<string, Holder>();
  let interactive = false;
  let pending = false;
  let selected: string | null = null;
  let cursor = 'e2';
  let cursorTouched = false;
  let keyboardMode = false;
  /** True while a pointer press is focusing the board (no keyboard cursor then). */
  let pointerFocus = false;
  let lastMove: [string, string] | null = null;
  let hint: string | null = null;
  let arrows: Arrow[] = [];
  let drag: DragState | null = null;
  let promo: PromotionChooser | null = null;
  let silentClose = false;
  let destroyed = false;
  let preset: CameraPreset = 'overview';
  let pose: Pose = presetPose('overview', 'white', 1, null);
  let camTween: { tween: Tween; to: Pose; resolve: () => void } | null = null;
  let dim = 0;
  let accent: 'gold' | 'trap' = 'gold';
  let dimTween: Tween | null = null;
  let width = 1;
  let height = 1;
  const timers = new Set<number>();
  const waiters = new Set<() => void>();
  const listeners: ((m: Uci) => void)[] = [];
  const tweens = new Set<Tween>();
  let raf = 0;

  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };
  const announce = (text: string) => {
    live.textContent = text;
  };

  // ---------- rendering on demand ----------
  function frame(now: number) {
    // -1 while drawing: changes made by the tweens below land in this frame.
    raf = -1;
    if (destroyed) return;
    try {
      for (const tw of [...tweens]) {
        const k = Math.min(1, Math.max(0, (now - tw.t0) / tw.ms));
        try {
          tw.step(k);
        } catch (err) {
          // A broken tween is dropped (and reported) rather than retried every frame.
          tweens.delete(tw);
          throw err;
        }
        if (k >= 1) {
          tweens.delete(tw);
          tw.done?.();
        }
      }
      renderer.render(scene, camera);
    } finally {
      // Whatever threw above, never leave raf at -1: invalidate() would never schedule again.
      raf = tweens.size && !destroyed ? requestAnimationFrame(frame) : 0;
    }
  }
  function invalidate() {
    if (!raf && !destroyed) raf = requestAnimationFrame(frame);
  }
  function tween(ms: number, step: (k: number) => void, done?: () => void): Tween {
    const tw: Tween = { t0: performance.now(), ms: Math.max(1, ms), step, done };
    tweens.add(tw);
    invalidate();
    return tw;
  }
  function stopTween(tw: Tween | null, finish = false) {
    if (!tw || !tweens.has(tw)) return;
    tweens.delete(tw);
    if (finish) {
      tw.step(1);
      tw.done?.();
    }
  }

  // ---------- board texture ----------
  function drawBoard() {
    const ctx = boardCanvas.getContext('2d');
    if (!ctx) return;
    const n = boardCanvas.width;
    const c = n / 8;
    ctx.save();
    ctx.clearRect(0, 0, n, n);
    if (orientation === 'black') {
      ctx.translate(n, n);
      ctx.rotate(Math.PI);
    }
    const css = (t: { color: T.Color }) => `#${t.color.getHexString(THREE.SRGBColorSpace)}`;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = squareAtCell(col, row, orientation);
        const light = (FILES.indexOf(sq[0]) + Number(sq[1]) - 1) % 2 === 1;
        ctx.fillStyle = css(light ? C.light : C.dark);
        ctx.fillRect(col * c, row * c, c + 0.5, c + 0.5);
      }
    }
    // Coordinates as on the 2D board: ranks down the left edge, files along the bottom.
    ctx.fillStyle = css(C.stage);
    ctx.globalAlpha = 0.44;
    ctx.font = `700 ${Math.round(c * 0.163)}px ${token('--font-sans') || 'sans-serif'}`;
    ctx.textBaseline = 'alphabetic';
    for (let row = 0; row < 8; row++) {
      ctx.textAlign = 'left';
      ctx.fillText(squareAtCell(0, row, orientation)[1], 0.074 * c, row * c + 0.2 * c);
    }
    for (let col = 0; col < 8; col++) {
      ctx.textAlign = 'right';
      ctx.fillText(squareAtCell(col, 7, orientation)[0], col * c + 0.926 * c, 7.94 * c);
    }
    ctx.restore();
    boardTexture.needsUpdate = true;
    invalidate();
  }

  // ---------- camera ----------
  const aspect = () => width / Math.max(1, height);
  function applyPose(p: Pose) {
    pose = p;
    camera.position.set(...p.position);
    camera.fov = p.fov;
    camera.aspect = aspect();
    camera.updateProjectionMatrix();
    camera.lookAt(...p.target);
    camera.updateMatrixWorld();
    invalidate();
  }
  function goTo(p: CameraPreset, ms: number): Promise<void> {
    if (destroyed) return Promise.resolve();
    preset = p;
    const to = presetPose(p, orientation, aspect(), lastMove);
    if (camTween) {
      stopTween(camTween.tween);
      camTween.resolve();
      camTween = null;
    }
    if (ms <= 0 || prefersReducedMotion()) {
      applyPose(to);
      return Promise.resolve();
    }
    const from = pose;
    return new Promise<void>((resolve) => {
      const state = {
        to,
        resolve,
        tween: tween(
          ms,
          (k) => applyPose(lerpPose(from, state.to, easeInOutCubic(k))),
          () => {
            if (camTween === state) camTween = null;
            resolve();
          },
        ),
      };
      camTween = state;
    });
  }

  function resize() {
    const r = surface.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (w === width && h === height) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    const to = presetPose(preset, orientation, aspect(), lastMove);
    if (camTween) camTween.to = to;
    else applyPose(to);
    invalidate();
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(surface);

  // ---------- pieces ----------
  function place(h: Holder, sq: string) {
    const { x, z } = squareCentre(sq);
    h.obj.position.set(x, 0, z);
    h.sq = sq;
    setBlob(h, 0);
  }
  /** The contact shadow stays on the board and tightens as the piece lifts. */
  function setBlob(h: Holder, y: number) {
    h.blob.position.y = -y + 0.0006;
    const s = h.blobScale * (1 - 0.45 * Math.min(1, y / 0.05));
    h.blob.scale.set(s, 1, s);
  }
  function makeHolder(code: string, sq: string): Holder {
    const obj = new THREE.Group();
    const piece = pieceSet.create(code);
    piece.traverse((o) => {
      if ((o as T.Mesh).isMesh) o.castShadow = true;
    });
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.raycast = () => {};
    blob.renderOrder = 2;
    obj.add(piece, blob);
    const h: Holder = { obj, blob, blobScale: pieceSet.radius(code) * 2.9, code, sq, motion: null };
    obj.userData.holder = h;
    place(h, sq);
    piecesGroup.add(obj);
    return h;
  }
  function removeHolder(h: Holder) {
    stopTween(h.motion);
    piecesGroup.remove(h.obj);
  }
  /** Run `step` as this piece's only motion. */
  function move(h: Holder, ms: number, step: (k: number) => void, done?: () => void) {
    stopTween(h.motion);
    h.motion = tween(ms, step, () => {
      h.motion = null;
      done?.();
    });
  }

  function renderPiecesInstant(next: Map<string, string>) {
    for (const h of holders.values()) removeHolder(h);
    holders.clear();
    for (const [sq, code] of next) holders.set(sq, makeHolder(code, sq));
    display = new Map(next);
    invalidate();
  }

  /** Arc the moved pieces to their squares, shrink the captured, grow the new. Returns ms. */
  function animateTo(next: Map<string, string>): number {
    const { slides, removed, added } = diffPlacement(display, next);
    if (!slides.length && !removed.length && !added.length) return 0;
    let longest = 0;
    const moving = new Map<string, Holder>();
    for (const s of slides) {
      const h = holders.get(s.from);
      if (h) moving.set(s.from, h);
    }
    const gone: Holder[] = [];
    for (const r of removed) {
      const h = holders.get(r.sq);
      if (h) gone.push(h);
    }
    for (const s of slides) holders.delete(s.from);
    for (const r of removed) holders.delete(r.sq);
    for (const s of slides) {
      const h = moving.get(s.from);
      if (!h) continue;
      holders.set(s.to, h);
      h.sq = s.to;
      const start = h.obj.position.clone();
      const end = squareCentre(s.to);
      // A dropped piece (already lifted and over its square) settles; a tapped one arcs.
      const fromRest = start.y < 1e-4;
      const ms = fromRest ? arcMs(s.from, s.to) : 160;
      const lift = fromRest ? arcHeight(s.from, s.to, s.code[1] === 'N') : 0;
      longest = Math.max(longest, ms);
      move(h, ms, (k) => {
        const e = pieceEase(k);
        const y = fromRest ? lift * Math.sin(Math.PI * Math.min(1, k * 1.02)) : start.y * (1 - e);
        h.obj.position.set(start.x + (end.x - start.x) * e, Math.max(0, y), start.z + (end.z - start.z) * e);
        setBlob(h, Math.max(0, y));
      });
    }
    const ms = Math.max(longest, 220);
    for (const h of gone) {
      move(
        h,
        ms,
        (k) => {
          // Taken: holds its ground until the attacker is nearly there, then sinks away.
          const s = 1 - Math.max(0, (k - 0.45) / 0.55) ** 1.5;
          h.obj.scale.setScalar(Math.max(0.001, s));
        },
        () => removeHolder(h),
      );
    }
    for (const a of added) {
      const h = makeHolder(a.code, a.sq);
      holders.set(a.sq, h);
      h.obj.scale.setScalar(0.001);
      move(h, ms, (k) => h.obj.scale.setScalar(Math.max(0.001, pieceEase(k))));
    }
    display = new Map(next);
    return ms;
  }

  function showPosition(next: Map<string, string>, animate: boolean): number {
    if (animate && !prefersReducedMotion()) return animateTo(next);
    for (const tw of [...tweens]) if (tw !== camTween?.tween && tw !== dimTween) stopTween(tw, true);
    renderPiecesInstant(next);
    return 0;
  }

  // ---------- marks ----------
  function putOnSquare(o: T.Object3D, sq: string) {
    const { x, z } = squareCentre(sq);
    o.position.set(x, 0, z);
  }

  function renderMarks(hover: string | null = null) {
    targets.clear();
    selMesh.visible = !!selected;
    if (selected && chess) {
      putOnSquare(selMesh, selected);
      const seen = new Set<string>();
      for (const m of legalFrom(chess, selected)) {
        if (seen.has(m.to)) continue;
        seen.add(m.to);
        const capture = !!chess.get(m.to) || m.isEnPassant();
        const t = new THREE.Mesh(capture ? capGeo : dotGeo, capture ? mat.capture : mat.target);
        t.renderOrder = 3;
        putOnSquare(t, m.to);
        targets.add(t);
      }
    }
    hoverMesh.visible = !!hover;
    if (hover) putOnSquare(hoverMesh, hover);
    invalidate();
  }

  function renderCursor() {
    putOnSquare(cursorMesh, cursor);
    cursorMesh.visible = keyboardMode && document.activeElement === surface && interactive;
    invalidate();
  }

  function select(sq: string) {
    selected = sq;
    cursor = sq;
    cursorTouched = true;
    renderCursor();
    renderMarks();
    const code = display.get(sq);
    if (code) announce(`Selected ${describePiece(code)} on ${sq}`);
  }
  function deselect() {
    if (!selected) return;
    selected = null;
    renderMarks();
  }

  // ---------- lights: last move, hint, flashes ----------
  function applyDim(d: number) {
    dim = d;
    const up = 1 - LIGHTS_OUT * d;
    key.intensity = LIGHTS.key.intensity * up;
    fill.intensity = LIGHTS.fill.intensity * up;
    rim.intensity = LIGHTS.rim.intensity * up;
    hemi.intensity = LIGHTS.hemi * up;
    scene.environmentIntensity = LIGHTS.env * up;
    beam.intensity = LIGHTS.hint * d;
    mat.ring.opacity = d;
    mat.ringGlow.opacity = (accent === 'trap' ? 0.4 : 0.22) * d;
    mat.trapWash.opacity = accent === 'trap' ? 0.24 * d : 0;
    mat.tint.opacity = Math.min(0.5, C.spot.alpha * 1.15) * (1 - d);
    invalidate();
  }

  function updateLights(instant = false) {
    tints.forEach((t, i) => {
      const sq = !hint && lastMove ? lastMove[i] : null;
      t.visible = !!sq;
      if (sq) putOnSquare(t, sq);
    });
    if (hint) {
      const { x, z } = squareCentre(hint);
      const lean = orientation === 'white' ? 0.12 : -0.12;
      beam.position.set(x, 0.6, z + lean);
      beam.target.position.set(x, 0.02, z);
      beam.target.updateMatrixWorld();
      putOnSquare(ring, hint);
      ring.visible = true;
    }
    const goal = hint ? 1 : 0;
    stopTween(dimTween);
    dimTween = null;
    if (instant || prefersReducedMotion() || goal === dim) {
      applyDim(goal);
      if (!hint) ring.visible = false;
      return;
    }
    const from = dim;
    dimTween = tween(
      SPOT_MS,
      (k) => applyDim(from + (goal - from) * spotEase(k)),
      () => {
        dimTween = null;
        if (!hint) ring.visible = false;
      },
    );
  }

  const flashes = new Set<T.Object3D>();
  function flash(sq: string, kind: 'error' | 'ok') {
    const colour = kind === 'error' ? C.trap : C.gold;
    const fillMat = basic(colour, 0);
    const lineMat = basic(colour, 0);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(squareGeo, fillMat), new THREE.Mesh(flashLine, lineMat));
    g.renderOrder = 3;
    putOnSquare(g, sq);
    overlays.add(g);
    flashes.add(g);
    const peak = kind === 'error' ? 0.3 : 0.22;
    const end = () => {
      overlays.remove(g);
      flashes.delete(g);
      for (const m of [fillMat, lineMat]) {
        owned.delete(m);
        m.dispose();
      }
      invalidate();
    };
    if (prefersReducedMotion()) {
      fillMat.opacity = peak;
      lineMat.opacity = 1;
      invalidate();
      later(end, FLASH_MS[kind]);
      return;
    }
    tween(
      FLASH_MS[kind],
      (k) => {
        const a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
        fillMat.opacity = peak * a;
        lineMat.opacity = a;
        // The found square pulses out a little, as on the 2D board.
        if (kind === 'ok') g.scale.setScalar(k < 0.3 ? 0.86 + 0.14 * (k / 0.3) : 1 + 0.06 * ((k - 0.3) / 0.7));
      },
      end,
    );
  }
  function clearFlashes() {
    for (const g of [...flashes]) {
      overlays.remove(g);
      flashes.delete(g);
    }
    invalidate();
  }

  // ---------- arrows ----------
  function arrowGeometry(a: Arrow): T.BufferGeometry {
    const A = squareCentre(a.from);
    const B = squareCentre(a.to);
    const df = Math.abs(FILES.indexOf(a.from[0]) - FILES.indexOf(a.to[0]));
    const dr = Math.abs(Number(a.from[1]) - Number(a.to[1]));
    const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
    // A knight's arrow leaves along the long leg and bends into the short one.
    const Cn = knight ? (dr > df ? { x: A.x, z: B.z } : { x: B.x, z: A.z }) : null;
    const unit = (p: { x: number; z: number }, q: { x: number; z: number }) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      return { x: (q.x - p.x) / l, z: (q.z - p.z) / l };
    };
    const u = unit(Cn ?? A, B);
    const headLen = ARROW.headLen * SQUARE;
    const half = ARROW.headHalf * SQUARE;
    const base = { x: B.x - u.x * headLen, z: B.z - u.z * headLen };
    const pts: { x: number; z: number }[] = [];
    if (Cn) {
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const m = 1 - t;
        pts.push({ x: m * m * A.x + 2 * m * t * Cn.x + t * t * base.x, z: m * m * A.z + 2 * m * t * Cn.z + t * t * base.z });
      }
    } else {
      pts.push(A, base);
    }
    const w = (ARROW.width * SQUARE) / 2;
    const pos: number[] = [];
    const tri = (p: { x: number; z: number }, q: { x: number; z: number }, r: { x: number; z: number }) =>
      pos.push(p.x, 0, p.z, q.x, 0, q.z, r.x, 0, r.z);
    // Arc-length positions, for the plan arrow's dashes.
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = along[along.length - 1];
    const dash = ARROW.dash * SQUARE;
    const period = (ARROW.dash + ARROW.gap) * SQUARE;
    // Dashes end flush with the head.
    const inDash = (s: number) => a.tone !== 'plan' || (((total - s) % period) + period) % period < dash;
    const normalAt = (i: number) => {
      const p = pts[Math.max(0, i - 1)];
      const q = pts[Math.min(pts.length - 1, i + 1)];
      const d = unit(p, q);
      return { x: -d.z, z: d.x };
    };
    // Sub-sample straight shafts so the dashes can break.
    const samples: { p: { x: number; z: number }; n: { x: number; z: number }; s: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const steps = a.tone === 'plan' ? Math.max(1, Math.ceil((along[i + 1] - along[i]) / (SQUARE * 0.04))) : 1;
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        samples.push({
          p: { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, z: pts[i].z + (pts[i + 1].z - pts[i].z) * t },
          n: Cn ? normalAt(i) : normalAt(0),
          s: along[i] + (along[i + 1] - along[i]) * t,
        });
      }
    }
    samples.push({ p: pts[pts.length - 1], n: Cn ? normalAt(pts.length - 1) : normalAt(0), s: total });
    for (let i = 0; i < samples.length - 1; i++) {
      const p = samples[i];
      const q = samples[i + 1];
      if (!inDash((p.s + q.s) / 2)) continue;
      const pl = { x: p.p.x + p.n.x * w, z: p.p.z + p.n.z * w };
      const pr = { x: p.p.x - p.n.x * w, z: p.p.z - p.n.z * w };
      const ql = { x: q.p.x + q.n.x * w, z: q.p.z + q.n.z * w };
      const qr = { x: q.p.x - q.n.x * w, z: q.p.z - q.n.z * w };
      tri(pl, pr, ql);
      tri(pr, qr, ql);
    }
    // Round cap at the tail.
    if (inDash(0)) {
      const n0 = samples[0].n;
      const back = { x: n0.z, z: -n0.x };
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const a0 = (Math.PI * i) / steps;
        const a1 = (Math.PI * (i + 1)) / steps;
        const at = (ang: number) => ({
          x: A.x + (n0.x * Math.cos(ang) + back.x * Math.sin(ang)) * w,
          z: A.z + (n0.z * Math.cos(ang) + back.z * Math.sin(ang)) * w,
        });
        tri(A, at(a0), at(a1));
      }
    }
    // Head.
    tri(B, { x: base.x - u.z * half, z: base.z + u.x * half }, { x: base.x + u.z * half, z: base.z - u.x * half });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return geo;
  }

  function renderArrows() {
    for (const child of [...arrowsGroup.children]) {
      (child as T.Mesh).geometry.dispose();
      arrowsGroup.remove(child);
    }
    for (const a of arrows) {
      if (a.from === a.to) continue;
      const m = new THREE.Mesh(arrowGeometry(a), a.tone === 'threat' ? mat.threat : a.tone === 'plan' ? mat.plan : mat.arrow);
      m.renderOrder = 4;
      arrowsGroup.add(m);
    }
    invalidate();
  }

  // ---------- moves ----------
  function emit(m: Uci) {
    pending = true;
    for (const cb of [...listeners]) cb(m);
  }
  function canInput() {
    return interactive && !!chess && !pending && !promo && !destroyed;
  }

  /** Client position of a world point, relative to the board root. */
  function toClient(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const r = surface.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, rect: r };
  }

  function attemptMove(from: string, to: string): boolean {
    if (!chess) return false;
    const moves = legalFrom(chess, from).filter((m) => m.to === to);
    if (!moves.length) return false;
    deselect();
    const base = chess;
    if (moves.some((m) => m.promotion)) {
      const shown = new Map(display);
      const pawn = shown.get(from)!;
      shown.delete(from);
      shown.set(to, pawn);
      showPosition(shown, true);
      const { x, z } = squareCentre(to);
      const p = toClient(x, 0, z);
      const col = Math.min(7, Math.max(0, Math.floor(((p.x - p.rect.left) / p.rect.width) * 8)));
      promo = openPromotion(
        root,
        { col, fromTop: p.y - p.rect.top < p.rect.height / 2, color: base.turn(), pieceUrl },
        (choice) => {
          promo = null;
          if (destroyed || silentClose) return;
          if (!choice) {
            showPosition(placement(base), true);
            surface.focus({ preventScroll: true });
            return;
          }
          const after = new Chess(base.fen());
          after.move({ from, to, promotion: choice });
          showPosition(placement(after), true);
          surface.focus({ preventScroll: true });
          emit({ from, to, promotion: choice });
        },
      );
      return true;
    }
    const after = new Chess(base.fen());
    after.move({ from, to });
    showPosition(placement(after), true);
    emit({ from, to });
    return true;
  }

  // ---------- picking ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  /** Squares under a pointer: pieces hit along the ray (nearest first), then the board square. */
  function pick(cx: number, cy: number, skip: Holder | null = null) {
    const r = surface.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return { pieces: [] as string[], ground: null, point: null };
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const pieces: string[] = [];
    for (const i of raycaster.intersectObjects(piecesGroup.children, true)) {
      let o: T.Object3D | null = i.object;
      while (o && !o.userData.holder) o = o.parent;
      const h = o?.userData.holder as Holder | undefined;
      if (h && h !== skip && h.sq && h.obj.scale.x > 0.5 && !pieces.includes(h.sq)) pieces.push(h.sq);
    }
    const p = raycaster.ray.intersectPlane(groundPlane, hit);
    return { pieces, ground: p ? squareFromPoint(p.x, p.z) : null, point: p ? { x: p.x, z: p.z } : null };
  }

  // ---------- pointer input ----------
  function cancelDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    try {
      if (surface.hasPointerCapture?.(d.pointerId)) surface.releasePointerCapture(d.pointerId);
    } catch {
      /* capture already gone */
    }
    if (d.active && d.holder) {
      const h = d.holder;
      const start = h.obj.position.clone();
      const end = squareCentre(d.from);
      if (prefersReducedMotion()) place(h, d.from);
      else
        move(h, 200, (k) => {
          const e = pieceEase(k);
          const y = start.y * (1 - e);
          h.obj.position.set(start.x + (end.x - start.x) * e, y, start.z + (end.z - start.z) * e);
          setBlob(h, y);
        });
    }
    root.classList.remove('tb3-board--dragging');
    renderMarks();
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || e.isPrimary === false) return;
    if (!canInput() || !chess) return;
    keyboardMode = false;
    renderCursor();
    if (drag) cancelDrag();
    const { pieces, ground } = pick(e.clientX, e.clientY);
    if (selected) {
      const from = selected;
      const to = [...pieces, ground].map((sq) => (sq ? resolveTarget(chess!, from, sq) : null)).find(Boolean);
      if (to) {
        e.preventDefault();
        attemptMove(from, to);
        return;
      }
    }
    const sq = pieces[0] ?? ground;
    if (!sq || !isOwn(chess, sq)) {
      deselect();
      return;
    }
    e.preventDefault();
    const wasSelected = selected === sq;
    select(sq);
    drag = { from: sq, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, active: false, wasSelected, holder: holders.get(sq) ?? null, hover: null };
    try {
      surface.setPointerCapture(e.pointerId);
    } catch {
      /* not supported */
    }
    pointerFocus = true;
    surface.focus({ preventScroll: true });
    pointerFocus = false;
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId || !chess) return;
    const d = drag;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_THRESHOLD_PX) return;
      d.active = true;
      root.classList.add('tb3-board--dragging');
    }
    e.preventDefault();
    const { ground, point } = pick(e.clientX, e.clientY, d.holder);
    if (d.holder && point) {
      stopTween(d.holder.motion);
      const lim = HALF + FRAME;
      d.holder.obj.position.set(Math.max(-lim, Math.min(lim, point.x)), LIFT, Math.max(-lim, Math.min(lim, point.z)));
      setBlob(d.holder, LIFT);
      invalidate();
    }
    const target = ground && ground !== d.from ? resolveTarget(chess, d.from, ground) : null;
    if (target !== d.hover) {
      d.hover = target;
      renderMarks(target);
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId || !chess) return;
    const d = drag;
    if (!d.active) {
      drag = null;
      try {
        surface.releasePointerCapture(d.pointerId);
      } catch {
        /* ignore */
      }
      if (d.wasSelected) deselect();
      return;
    }
    const { ground } = pick(e.clientX, e.clientY, d.holder);
    const to = ground && ground !== d.from ? resolveTarget(chess, d.from, ground) : null;
    if (!to) {
      cancelDrag();
      return;
    }
    drag = null;
    try {
      surface.releasePointerCapture(d.pointerId);
    } catch {
      /* ignore */
    }
    root.classList.remove('tb3-board--dragging');
    attemptMove(d.from, to);
  }

  // ---------- keyboard ----------
  const KEY_STEP: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };

  function onKeyDown(e: KeyboardEvent) {
    if (promo || destroyed || !interactive || !chess) return;
    const step = KEY_STEP[e.key];
    if (step) {
      e.preventDefault();
      keyboardMode = true;
      const { x, y } = squareXY(cursor, orientation);
      cursor = squareAtCell(Math.min(7, Math.max(0, x + step[0])), Math.min(7, Math.max(0, y + step[1])), orientation);
      cursorTouched = true;
      renderCursor();
      const code = display.get(cursor);
      announce(`${cursor}, ${code ? describePiece(code) : 'empty'}`);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      keyboardMode = true;
      renderCursor();
      if (!canInput()) return;
      if (selected) {
        const to = resolveTarget(chess, selected, cursor);
        if (to && attemptMove(selected, to)) return;
        if (cursor === selected) {
          deselect();
          announce('Selection cleared');
          return;
        }
      }
      if (isOwn(chess, cursor)) select(cursor);
      else if (selected) {
        deselect();
        announce('Selection cleared');
      }
      return;
    }
    if (e.key === 'Escape' && (selected || drag)) {
      e.preventDefault();
      cancelDrag();
      deselect();
      announce('Selection cleared');
    }
  }

  const onLostCapture = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.pointerId && drag.active) cancelDrag();
  };
  const onContext = (e: Event) => e.preventDefault();
  const onFocus = () => {
    if (!pointerFocus) keyboardMode = keyboardMode || surface.matches(':focus-visible');
    renderCursor();
  };
  const onBlur = () => renderCursor();
  const onContextLost = (e: Event) => e.preventDefault();
  const onContextRestored = () => invalidate();
  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerUp);
  surface.addEventListener('pointercancel', cancelDrag);
  surface.addEventListener('lostpointercapture', onLostCapture);
  surface.addEventListener('keydown', onKeyDown);
  surface.addEventListener('contextmenu', onContext);
  surface.addEventListener('focus', onFocus);
  surface.addEventListener('blur', onBlur);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  function closePromo(silent = false) {
    silentClose = silent;
    promo?.cancel();
    promo = null;
    silentClose = false;
  }

  // ---------- test hook ----------
  const hookOn = import.meta.env.DEV || new URLSearchParams(window.location.search).has('e2e');
  const hook: ThreeBoardHook = {
    squareToClient(sq) {
      const { x, z } = squareCentre(sq);
      const code = display.get(sq);
      const p = toClient(x, code ? pieceSet.height(code) * 0.45 : 0, z);
      return { x: p.x, y: p.y };
    },
    pieceSource: pieceSet.source,
  };
  if (hookOn) window.__trapdoor3d = hook;

  // ---------- first frame ----------
  drawBoard();
  void document.fonts?.load(`700 20px ${token('--font-sans') || 'sans-serif'}`).then(() => !destroyed && drawBoard(), () => {});
  resize();
  applyPose(presetPose('overview', orientation, aspect(), null));
  applyDim(0);
  root.dataset.pieces = pieceSet.source;

  // Compile every shader now, in its own task behind the loading pill, one of each piece
  // standing in, so the first frame on stage does not stall on it.
  const warm = new THREE.Group();
  for (const code of PIECE_CODES) warm.add(pieceSet.create(code));
  warm.position.y = -1;
  scene.add(warm);
  try {
    renderer.compile(scene, camera);
  } catch {
    /* compiling early is only an optimisation */
  }
  scene.remove(warm);
  await yieldToMain();

  const camApi: CameraApi = { goTo };

  return {
    camera: camApi,
    pieceSource: pieceSet.source,

    setPosition(fen, opts = {}) {
      if (destroyed) return Promise.resolve();
      const next = new Chess(fen);
      if (drag) cancelDrag();
      closePromo(true);
      clearFlashes();
      chess = next;
      root.dataset.fen = next.fen();
      pending = false;
      selected = null;
      lastMove = opts.lastMove ?? null;
      const ms = showPosition(placement(next), !!opts.animate);
      renderMarks();
      updateLights();
      if (lastMove) {
        const code = display.get(lastMove[1]);
        if (code) announce(`Last move: ${describePiece(code)} ${lastMove[0]} to ${lastMove[1]}`);
      }
      if (!ms) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiters.add(resolve);
        later(() => {
          waiters.delete(resolve);
          resolve();
        }, ms);
      });
    },

    setArrows(a) {
      arrows = [...a];
      renderArrows();
    },

    setHighlight(sq, kind: HighlightTone = 'hint') {
      if (sq === null) hint = null;
      else if (kind === 'focus') return; // a 2D stage effect (Explore, the 2D punchline); the 3D stage lights its own way
      else if (kind === 'hint') hint = sq;
      else {
        flash(sq, kind);
        if (kind === 'ok') hint = null;
      }
      updateLights();
    },

    setAccent(tone) {
      if (tone === accent) return;
      accent = tone;
      const ringColour = tone === 'trap' ? C.threat : C.gold;
      mat.ring.color.copy(ringColour.color);
      mat.ringGlow.color.copy(tone === 'trap' ? C.trap.color : C.gold.color);
      beam.color.copy(tone === 'trap' ? C.warm.color.clone().lerp(C.threat.color, 0.35) : C.warm.color);
      applyDim(dim);
    },

    setOrientation(s) {
      if (s === orientation) return;
      if (drag) cancelDrag();
      closePromo();
      orientation = s;
      if (!cursorTouched) cursor = s === 'white' ? 'e2' : 'e7';
      rig.rotation.y = s === 'black' ? Math.PI : 0;
      if (camTween) {
        stopTween(camTween.tween);
        camTween.resolve();
        camTween = null;
      }
      applyPose(presetPose(preset, s, aspect(), lastMove));
      drawBoard();
      renderCursor();
      updateLights(true);
      clearFlashes();
    },

    setInteractive(on) {
      interactive = on;
      root.classList.toggle('tb3-board--interactive', on);
      if (on && pending && chess) {
        pending = false;
        renderPiecesInstant(placement(chess));
      }
      if (!on) {
        if (drag) cancelDrag();
        closePromo();
        deselect();
      }
      renderCursor();
    },

    onMove(cb) {
      listeners.push(cb);
    },

    destroy() {
      if (destroyed) return;
      closePromo(true);
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      tweens.clear();
      camTween?.resolve();
      camTween = null;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const w of waiters) w();
      waiters.clear();
      listeners.length = 0;
      ro?.disconnect();
      surface.removeEventListener('pointerdown', onPointerDown);
      surface.removeEventListener('pointermove', onPointerMove);
      surface.removeEventListener('pointerup', onPointerUp);
      surface.removeEventListener('pointercancel', cancelDrag);
      surface.removeEventListener('lostpointercapture', onLostCapture);
      surface.removeEventListener('keydown', onKeyDown);
      surface.removeEventListener('contextmenu', onContext);
      surface.removeEventListener('focus', onFocus);
      surface.removeEventListener('blur', onBlur);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      for (const child of [...arrowsGroup.children]) (child as T.Mesh).geometry.dispose();
      for (const d of owned) d.dispose();
      owned.clear();
      pieceSet.dispose();
      key.shadow.map?.dispose();
      scene.clear();
      renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (window.__trapdoor3d === hook) delete window.__trapdoor3d;
      root.remove();
    },
  };
}

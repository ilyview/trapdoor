# Chess Opening Trainer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-friendly web app that teaches an aggressive 11-opening repertoire through Explore, spaced-repetition Drill, and a cinematic 3D Trap gallery.

**Architecture:** Vite + TypeScript with no UI framework. Openings are typed data files validated by chess.js in tests. One `BoardView` interface has two implementations: an SVG board (default, no WebGL) and a lazily loaded three.js board using Meshy GLB pieces. Screens are plain TS modules mounted by a tiny hash router. All state lives in localStorage.

**Tech Stack:** Vite 6, TypeScript 5 (strict), chess.js 1.x, three.js (GLTFLoader, lazy import), Vitest + happy-dom, Playwright (smoke), vite-plugin-pwa, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-04-chess-opening-trainer-design.md`

## Global Constraints

- All text is English.
- Every move's `idea` is exactly one plain sentence, ≤ 140 characters, with no unexplained jargon.
- Main lines run 10–12 full moves (20–24 plies). Each opening has 2–3 sidelines, including one "if they don't play along" line of 5–6 moves where the entry depends on the opponent.
- Halloween and Latvian state plainly that they are objectively unsound and include the best defence as a sideline.
- Bertin Gambit = C35, 1.e4 e5 2.f4 exf4 3.Nf3 Be7 4.Bc4 Bh4+ 5.g3. Italian main line = Giuoco Pianissimo (4.c3 Nf6 5.d3). Albin replaces QGD. Najdorf is tagged `advanced: true`, excluded from the daily queue until enabled.
- Every opening name and ECO code matches the Lichess `chess-openings` TSV (snapshot vendored in `tests/fixtures/eco/`).
- Drill defaults to the 2D board. The 2D board never imports three.js.
- `prefers-reduced-motion: reduce` turns off all piece tweens, camera moves and cinematic sequences (instant moves, step-through).
- Mobile first: usable at 360×640 portrait. Moves can be made by tap-tap as well as by drag.
- 3D budget per piece: ≤ 5,000 triangles (pawn ≤ 2,000), textures ≤ 512×512, total GLB payload ≤ 1.5 MB.
- Meshy: at most 3 knight attempts. If none is approved, use a code-built lathe set in the same style.
- Two user gates: Figma link approval (Task 2) and knight preview approval (Task 3). No app code starts before the Figma OK.

## Review Focus

1. **Underpromotion in Drill:** the Albin's Lasker Trap ends 7…fxg1=N+. Promotion input must offer all four pieces and accept the knight (test in Task 9 and Task 12).
2. **Phone touch input:** tap-to-select, tap-to-move must work without drag, and the board must fit 360 px wide with no horizontal scroll (Playwright test in Task 11).
3. **Corrupt or old localStorage:** bad JSON or an older schema version must not crash the app; it migrates or resets with a notice (test in Task 7).
4. **No WebGL, or GLB fails to load:** the 3D toggle is disabled with a short reason and 2D keeps working (test in Task 13).
5. **Castling input:** dragging the king two squares and tapping king then rook both count as castling (test in Task 9).

---

## Phase A — Design (gated)

### Task 1: Design direction

**Files:** Create `DESIGN.md`, `design/tokens.json`.

- [ ] Run `/impeccable init`. Answer its questions from the spec: the brief is a premium, tactile, focused study tool, not a dashboard and not neon.
- [ ] Use ui-ux-pro-max to choose the palette (light board and dark board both pass WCAG AA for text), the font pairing (a display face plus a readable text face, plus a tabular face for move notation) and motion presets (micro ≤ 160 ms, piece move 220–320 ms, cinematic ≤ 2.5 s per beat).
- [ ] Apply design-taste-frontend rules. Name the one or two memorable moments: the Trap gallery punchline and possibly the Drill "line mastered" moment. Everything else gets quiet micro-interactions.
- [ ] Write the tokens (color, type scale, spacing, radius, elevation, motion) to `design/tokens.json`. DESIGN.md references them.
- Done when: DESIGN.md exists, impeccable accepts it, and the tokens file parses.

### Task 2: Figma screens and variables — GATE

- [ ] Create a Figma file (create_new_file, then create_session). Set up variable collections Color (light/dark modes), Type, Space, Radius and Motion from `design/tokens.json`.
- [ ] Design the screens on desktop (1440) and mobile (390): Home/opening picker with per-opening progress, Explore, Drill (2D board, hint and answer states), Trap gallery (3D still with caption). Components: board, move list, idea card, progress ring/bar, mode switcher, 2D/3D toggle.
- [ ] Take a screenshot of each frame with get_screenshot and check against DESIGN.md.
- [ ] **Stop: send the Figma link to the user and wait for an explicit OK.** Make any requested changes before going on.

### Task 3: Meshy chess set — GATE

**Files:** Create `public/models/{king,queen,rook,bishop,knight,pawn}.glb`, `design/meshy-prompts.md`.

- [ ] Write a style prompt from DESIGN.md: material, finish and silhouette, with a shared style for all six pieces. Save it to `design/meshy-prompts.md`.
- [ ] Generate the knight in Meshy (low-poly or remesh to ≤ 5k tris, 512 px texture, GLB). Render a preview image.
- [ ] **Stop: show the user the knight preview and wait for an OK.** At most 3 attempts. If none is approved, record the fallback decision and skip to the lathe set in Task 13.
- [ ] Generate the other five pieces with the same style settings. Check the triangle count and texture size of each with `npx gltf-transform inspect`. Compress with `gltf-transform optimize --texture-size 512`.
- Done when: six GLBs are within budget and the total is ≤ 1.5 MB.

## Phase B — Build

### Task 4: Scaffold and tokens

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `src/styles/tokens.css`, `src/styles/base.css`, `.gitignore`.

**Produces:** `npm run dev | build | test | test:e2e`. CSS custom properties named exactly like the Figma variables (`--color-*`, `--space-*`, `--font-*`, `--motion-*`).

- [ ] `git init`, scaffold Vite vanilla-ts, add chess.js, vitest, happy-dom, @playwright/test.
- [ ] Generate `tokens.css` from the Figma variables (get_variable_defs), not from memory. Include a `@media (prefers-reduced-motion: reduce)` block that sets every `--motion-*` duration to `0ms`.
- [ ] `npm run build` and `npm test` (with an empty passing suite) both succeed.
- [ ] Commit `chore: scaffold vite + ts with design tokens`.

### Task 5: Opening data model and validator

**Files:** Create `src/data/types.ts`, `src/data/expand.ts`, `tests/data/validate.test.ts`, `tests/fixtures/eco/{a,b,c,d,e}.tsv`.

**Produces:**
```ts
type Side = 'white' | 'black';
interface Arrow { from: string; to: string; tone?: 'move' | 'threat' | 'plan' }
interface Ply { san: string; idea: string; arrows?: Arrow[] }
interface Line { id: string; name: string; branchPly: number; moves: Ply[]; deviation?: boolean }
// branchPly = number of main-line plies played before `moves` starts (0 for main line)
interface Trap { id: string; name: string; side: 'for' | 'against'; moves: Ply[]; punchlinePly: number; caption: string }
interface Opening { id: string; name: string; eco: string; lichessName: string; side: Side;
  summary: string; honesty?: string; advanced?: boolean;
  main: Line; sidelines: Line[]; traps: Trap[]; plans: string[] }
function expandLine(o: Opening, lineId: string): Ply[]   // full ply list from the start position
function fenAfter(plies: Ply[], n: number): string
```

- [ ] Write `validate.test.ts`, which loops over `ALL_OPENINGS` and asserts the following for every line and trap:
  - each SAN is legal via chess.js;
  - `idea` matches `/^[^.!?]+[.!?]$/` and is ≤ 140 characters;
  - the main line has 20–24 plies;
  - there are 2–3 sidelines;
  - `lichessName` + `eco` + the entry moves appear in the vendored TSV;
  - `punchlinePly < moves.length`;
  - the Halloween and Latvian entries have `honesty`;
  - the Najdorf has `advanced`.
- [ ] Copy the Lichess TSVs into the fixtures. Implement the types, `expandLine` and `fenAfter`. Run with a one-opening stub until it passes.
- [ ] Commit `feat: opening data model and legality validator`.

### Task 6: Opening content (11 files)

**Files:** Create `src/data/openings/{accelerated-london,italian,evans,ruy-lopez,halloween,bertin,latvian,caro-kann,najdorf,albin,kings-indian}.ts` and `src/data/openings/index.ts` (exports `ALL_OPENINGS: Opening[]`).

- [ ] For each opening, before writing it, confirm the main line and each sideline name and ECO in the TSV. Choose sidelines from the most common replies at club level: use the Lichess explorer with ratings 1000–1600 where reachable, otherwise the most frequent continuations in the TSV.
- [ ] Main lines to use (extend to 20–24 plies along these):
  - London: 2…Nf6 3.e3 c5 4.c3 Nc6 5.Nd2 e6 6.Ngf3 Bd6 7.Bg3 O-O 8.Bd3
  - Italian: 3…Bc5 4.c3 Nf6 5.d3 d6 6.O-O O-O 7.Re1 a6 8.Bb3
  - Evans: 4.b4 Bxb4 5.c3 Ba5 6.d4 exd4 7.O-O
  - Ruy Lopez: 3…a6 4.Ba4 Nf6 5.O-O Be7 6.Re1 b5 7.Bb3 d6 8.c3 O-O 9.h3
  - Halloween: 4…Nxe5 5.d4 Nc6 6.d5 Ne5 7.f4 Ng6 8.e5 Ng8 9.d6
  - Bertin: 5.g3 fxg3 6.O-O gxh2+ 7.Kh1
  - Latvian: 3.Nxe5 Qf6 4.d4 d6 5.Nc4 fxe4
  - Caro-Kann: 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Bf5 5.Ng3 Bg6 6.h4 h6 7.Nf3 Nd7 8.h5 Bh7 9.Bd3 Bxd3 10.Qxd3
  - Najdorf: 5…a6 6.Be3 e5 7.Nb3 Be6
  - Albin: 3.dxe5 d4 4.Nf3 Nc6 5.g3 Be6
  - King's Indian: 3.Nc3 Bg7 4.e4 d6 5.Nf3 O-O 6.Be2 e5 7.O-O Nc6 8.d5 Ne7
- [ ] Traps: at least one per gambit, including the Lasker Trap in the Albin (4.e3? Bb4+ 5.Bd2 dxe3 6.Bxb4?? exf2+ 7.Ke2 fxg1=N+), plus the best-known club-level trap for each other opening.
- [ ] Three to five plain-language plan bullets per opening.
- [ ] `npm test` passes for all 11 openings. Commit `feat: add 11-opening repertoire`, one commit per colour.

### Task 7: Storage and spaced repetition

**Files:** Create `src/srs/schedule.ts`, `src/srs/store.ts`, `tests/srs/*.test.ts`.

**Produces:**
```ts
type Grade = 0 | 1 | 2;   // 0 = needed answer, 1 = needed hint, 2 = clean
interface Card { id: string; ease: number; intervalDays: number; reps: number; lapses: number; due: number }
function newCard(id: string, now: number): Card
function review(c: Card, g: Grade, now: number): Card
function cardId(openingId: string, lineId: string): string
function dueCards(cards: Card[], now: number, opts: { includeAdvanced: boolean }): Card[]
interface Store { load(): AppState; save(s: AppState): void }  // AppState = { version: 1, cards: Record<string, Card>, settings: { boardMode: '2d'|'3d', includeAdvanced: boolean } }
function progress(o: Opening, cards: Record<string, Card>): { learned: number; due: number; mastered: number; total: number }
```

- [ ] Tests:
  - grade 0 → due within 10 minutes, `lapses + 1`;
  - grade 1 → interval smaller than grade 2's;
  - three clean reviews in a row → interval ≥ 6 days;
  - `ease` never drops below 1.3;
  - `load()` with corrupt JSON, `version: 0` or missing localStorage returns defaults and sets `state.notice`;
  - `progress` counts "mastered" when interval ≥ 21 days.
- [ ] Implement SM-2 style. Commit `feat: srs scheduler and versioned storage`.

### Task 8: Drill engine

**Files:** Create `src/drill/engine.ts`, `tests/drill/engine.test.ts`.

**Produces:**
```ts
interface DrillState { plies: Ply[]; player: Side; index: number; misses: number; worstGrade: Grade; done: boolean }
function startDrill(plies: Ply[], player: Side): DrillState   // auto-plays opponent plies up to the player's first move
function submit(s: DrillState, san: string): { state: DrillState; result: 'correct' | 'hint' | 'reveal'; opponentReply?: string }
function hintSquare(s: DrillState): string   // from-square of the expected move
function pickLine(o: Opening, cards: Record<string, Card>, now: number): string   // lineId; due lines first, then least-practiced
```

- [ ] Tests:
  - correct move advances and returns the opponent's reply;
  - first wrong → `'hint'`, `worstGrade = 1`;
  - second wrong → `'reveal'`, `worstGrade = 0`, and the expected move is applied;
  - a SAN that is a different notation of the same move (e.g. `exd5` vs `pxd5` input normalised through chess.js) counts as correct;
  - when playing Black, the first state has White's move already played;
  - `done` after the last ply.
- [ ] Commit `feat: drill engine`.

### Task 9: SVG board (`BoardView`)

**Files:** Create `src/board/types.ts`, `src/board/svg-board.ts`, `src/board/promotion.ts`, `src/board/svg-board.css`, `tests/board/svg-board.test.ts`.

**Produces:**
```ts
interface BoardView {
  setPosition(fen: string, opts?: { lastMove?: [string, string]; animate?: boolean }): Promise<void>;
  setArrows(a: Arrow[]): void; setHighlight(sq: string | null, tone?: 'hint' | 'error' | 'ok'): void;
  setOrientation(s: Side): void; setInteractive(on: boolean): void;
  onMove(cb: (uci: { from: string; to: string; promotion?: 'q'|'r'|'b'|'n' }) => void): void;
  destroy(): void;
}
function createSvgBoard(el: HTMLElement): BoardView
```

- [ ] Tests (happy-dom):
  - tap e2 then e4 emits `{from:'e2',to:'e4'}`;
  - king e1→g1 emits castling, and tap king then rook h1 is mapped to g1;
  - a pawn to the last rank opens the promotion chooser with 4 options, and choosing `n` emits `promotion:'n'`;
  - with reduced motion, `setPosition` resolves without a transition;
  - orientation black puts a1 at the top right.
- [ ] Draw the pieces as inline SVG symbols in the Figma style. Add pointer events for drag and tap, and keyboard move entry (arrow keys plus Enter) for accessibility.
- [ ] Commit `feat: svg board`.

### Task 10: App shell, home, progress

**Files:** Create `src/app/router.ts`, `src/app/shell.ts`, `src/screens/home.ts`, `src/ui/progress.ts`, `src/ui/*.css`.

**Interfaces:** Routes are `#/`, `#/explore/:openingId/:lineId?`, `#/drill/:openingId?` and `#/traps/:openingId?/:trapId?`. Each screen exports `mount(el, params, ctx): () => void` (returns its unmount function). `ctx = { store, openings }`.

- [ ] Build from the Figma frames using get_design_context per frame, and use only token variables, no raw hex.
- [ ] The home screen groups openings by White and Black, shows the `progress()` visual per opening and a "due today" count, and has an advanced toggle for the Najdorf.
- [ ] Commit `feat: app shell and home`.

### Task 11: Explore screen

**Files:** Create `src/screens/explore.ts`, `tests/e2e/explore.spec.ts`.

- [ ] Step with ←/→, buttons and swipe. Show the idea card, arrows and a move list with branch chips for sidelines. Mark trap plies inline, linking to the gallery. Show the honesty note at the top for Halloween and Latvian.
- [ ] Playwright, at 360×640 and 1440×900:
  - load the Italian, press → 5 times, and the board FEN equals `fenAfter(main, 5)`;
  - there is no horizontal scroll at 360 px;
  - clicking a sideline chip switches the line.
- [ ] Commit `feat: explore mode`.

### Task 12: Drill screen

**Files:** Create `src/screens/drill.ts`, `tests/e2e/drill.spec.ts`.

- [ ] Pick a colour or opening, then the line is chosen by `pickLine`. Show the opening and line name before the first move. On a hint, call `setHighlight(hintSquare, 'hint')`. On a reveal, animate the answer. At the end, call `review()` and save. The 2D board is the default, with a 2D/3D toggle.
- [ ] Playwright:
  - play the Italian main line correctly by taps, and the card is saved with `reps: 1`;
  - one wrong move shows the hint highlight;
  - the Albin Lasker Trap drill accepts the `=N` underpromotion via the chooser.
- [ ] Commit `feat: drill mode`.

### Task 13: 3D board

**Files:** Create `src/board3d/three-board.ts`, `src/board3d/pieces.ts`, `src/board3d/lathe-fallback.ts`, `src/board3d/webgl.ts`, `tests/board3d/webgl.test.ts`.

**Produces:** `function canUseWebGL(): boolean`, `async function createThreeBoard(el: HTMLElement): Promise<BoardView>` (dynamic `import('three')` inside), and `function playSequence(view: BoardView & { camera: CameraApi }, beats: Beat[]): Promise<void>` used by Task 14.

- [ ] Build the scene: soft studio lighting (key + fill + rim, soft contact shadows), board material from tokens, pieces loaded from GLB with one shared material per colour. Moves are arc tweens of 220–320 ms. Pixel ratio is capped at 2, rendering is on demand (only while animating), and the scene is disposed on unmount.
- [ ] Tests:
  - `canUseWebGL()` returns false when `getContext` returns null, and the toggle is then disabled with the text "3D needs WebGL — 2D board is active";
  - a rejected GLB load falls back to lathe pieces without throwing;
  - the `svg-board` bundle chunk contains no `three` import (assert on the `vite build` manifest).
- [ ] Commit `feat: 3d board`.

### Task 14: Trap gallery

**Files:** Create `src/screens/traps.ts`, `src/traps/beats.ts`, `tests/traps/beats.test.ts`.

**Produces:** `type Beat = { ply: number; camera?: 'overview'|'follow'|'punchline'; holdMs: number; caption?: string }` and `function beatsFor(t: Trap): Beat[]` (a quick lead-in, slow down near `punchlinePly`, a hero camera on the punchline).

- [ ] Show gallery cards per gambit. Opening one plays the sequence in 3D. With reduced motion or no WebGL, it becomes a 2D step-through with the same captions.
- [ ] Tests:
  - `beatsFor` ends on `punchlinePly` with `camera: 'punchline'`;
  - the total duration is ≤ 12 s;
  - with reduced motion, every `holdMs` is 0 and the camera is undefined.
- [ ] Commit `feat: trap gallery`.

### Task 15: PWA and hosting

**Files:** Modify `vite.config.ts`. Create `public/manifest.webmanifest` and `.github/workflows/pages.yml`.

- [ ] Add vite-plugin-pwa to precache the app shell and GLBs, so it works offline after the first visit. Set `base` for GitHub Pages.
- [ ] Create a GitHub repo (with `gh`) and a Pages workflow, and deploy. Check that the site opens and installs on a phone-sized viewport.
- [ ] Commit `feat: pwa and pages deploy`.

## Phase C — Assets and quality gates

### Task 16: Canva assets

**Files:** Create `public/icons/*`, `public/og.png` (1200×630), `print/cheatsheets/<opening>.pdf` ×11.

- [ ] In Canva, using the final app's palette and fonts, create the app icon (export 512/192/180/32 sizes plus a favicon), the share image, and one A4 cheat sheet per opening (main line in figurine notation, 2–3 key traps with a diagram, plans). Copy the text from the opening data files so it matches exactly.
- [ ] Wire the icons into the manifest and `<head>`, and add `og:image`. Commit `feat: icons, share image, cheat sheets`.

### Task 17: Quality gates

- [ ] `npx impeccable detect src/` and `npx impeccable detect <dev-server-url>`, then fix the findings.
- [ ] Review in Chrome with the Impeccable extension, on the user's computer if the extension is only there.
- [ ] Run the impeccable-finish-reviewer and impeccable-motion-reviewer agents and apply their material fixes.
- [ ] `npm test`: all 11 openings' lines and traps are legal through chess.js.
- [ ] 3D performance: Chrome DevTools performance trace with CPU 4× slowdown at 1440×900; the Trap gallery sustains ≥ 50 fps median with no long task > 100 ms during a sequence. Run 2D with WebGL disabled (`--disable-webgl`) and complete the Explore and Drill smoke tests.
- [ ] Final whole-branch review, then redeploy.

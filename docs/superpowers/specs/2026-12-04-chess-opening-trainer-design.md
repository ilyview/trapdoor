# Chess Opening Trainer — Design

Date: 2026-12-04
Status: approved by user 2026-12-04

## Intent and why

A personal opening trainer for one player: currently under 1000 on chess.com (10-minute rapid), aiming for a lifetime goal of 3000. They want openings that **win games at their level** ("annihilate my enemies"): aggressive, trap-rich lines, learned well enough to play from memory under a clock.

It must feel like a premium, tactile, focused study tool — not a generic dashboard, not neon gamer style.

Success looks like: the player opens it daily, drills a few due lines in minutes, recognises the traps in real games, and the repertoire can grow deeper as their rating grows.

## Goals

- 11 openings (6 for White, 5 for Black) covering 1.e4 and 1.d4 from both sides.
- Per opening: main line (~10–12 moves), 2–3 sidelines chosen from what club-level players actually play, a one-sentence plain-language idea for every move, typical traps (for and against the player), and the plans after the opening.
- Three learning modes: **Explore**, **Drill** (spaced repetition), **Trap gallery** (cinematic 3D).
- Visual progress per opening.
- 3D board (three.js, Meshy-generated pieces) and a crisp 2D SVG board, with a toggle. 2D is the default in Drill.
- Works on mobile. Respects `prefers-reduced-motion`. 2D works without WebGL.

## Non-goals

- No engine analysis, no online play, no accounts or server. Everything is local (localStorage).
- No in-app line editor (decided: lines live in typed data files; the data model must allow an editor later).
- No PGN import for now.

## Anti-goals (would be a failure even if it works)

- Wrong or illegal move orders, or misnamed openings.
- Hiding that the Halloween and Latvian gambits are objectively unsound: the explanations say so and the best defence appears as a sideline.
- Theory dumps: explanations longer than one plain sentence per move, jargon a 1k player can't parse.
- A dashboard look, neon, or motion that gets in the way of studying.
- 3D that stutters on a mid-range laptop or blocks 2D use.

## Repertoire (decided)

All move orders and names verified against the Lichess `chess-openings` dataset (ECO codes) before use, and every line played through chess.js in an automated test.

| Colour | Opening | ECO | Entry |
|---|---|---|---|
| White | Accelerated London | D00 | 1.d4 d5 2.Bf4 |
| White | Italian Game | C50 | 1.e4 e5 2.Nf3 Nc6 3.Bc4 |
| White | Evans Gambit | C51 | … 3.Bc4 Bc5 4.b4 |
| White | Ruy Lopez | C60+ | 1.e4 e5 2.Nf3 Nc6 3.Bb5 |
| White | Halloween Gambit | C47 | 1.e4 e5 2.Nf3 Nc6 3.Nc3 Nf6 4.Nxe5 |
| White | Bertin Gambit | C35 | 1.e4 e5 2.f4 exf4 3.Nf3 Be7 4.Bc4 Bh4+ 5.g3 |
| Black | Latvian Gambit | C40 | 1.e4 e5 2.Nf3 f5 |
| Black | Caro-Kann | B10+ | 1.e4 c6 (the one solid "safe day" choice) |
| Black | Sicilian Najdorf | B90 | 1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6 (tagged "advanced", off the daily queue until enabled) |
| Black | Albin Countergambit | D08 | 1.d4 d5 2.c4 e5 (replaces QGD for aggression; Lasker Trap) |
| Black | King's Indian | E60+ | 1.d4 Nf6 2.c4 g6 |

**Bertin Gambit choice:** Lichess has exactly one line by that name — C35, King's Gambit Accepted: Cunningham Defense, Bertin Gambit (also called the Three Pawns Gambit). Other sources use the name loosely; we follow Lichess/ECO. Because it only arises after Black's Cunningham (3…Be7 4…Bh4+), the trainer shows the King's Gambit route into it and what to do if Black doesn't cooperate.

**Opponent doesn't cooperate (builder's call):** every opening whose entry depends on the opponent (Halloween needs 3…Nf6, Bertin needs 3…Be7/4…Bh4+, Latvian needs 2.Nf3, Albin needs 2.c4, King's Indian expects c4, London assumes 1…d5) gets one short "if they don't play along" line for the most common deviation, 5–6 moves, counted among its 2–3 sidelines. No extra full openings.

**Shared positions (builder's call):** each opening has its own move tree. Drill always tells you which opening and line you're drilling before the first move, so 3.Bc4 vs 3.Bb5 vs 3.Nc3 is never ambiguous. The Italian's main line is the Giuoco Pianissimo (4.c3 Nf6 5.d3), so it doesn't overlap the Evans (4.b4).

**Sideline selection:** prefer the replies club players actually choose (Lichess explorer at lower rating bands where available), not grandmaster theory.

## Learning modes

**Explore** — step through a line (arrow keys, buttons, swipe on mobile). Board arrows show the move and the idea; a short sentence explains it. Branch points let you switch to a sideline. Traps are marked inline.

**Drill** — choose a colour (or an opening). You play your side from memory; the app plays the opponent's moves, picking among the main line and sidelines. Wrong move → first a hint (e.g. highlight the piece to move), second miss → show the answer and replay it. Each line is a card in a spaced-repetition scheduler (SM-2 style); missed lines come back sooner. Stored in localStorage with a versioned schema.

**Trap gallery** — the punchline positions of each gambit (and the traps you must avoid) played as short cinematic sequences on the 3D board: camera move, piece motion, the final blow. Reduced-motion users get a calm step-through instead.

**Progress** — per opening, a visual showing how much of each line is learned / due / mastered.

## How it gets built (my calls, user handed over the stack)

- **Vite + TypeScript, no UI framework.** Smallest, fastest, full control of motion. Custom SVG board (not chessground — GPL and hard to restyle). three.js loaded lazily only when 3D is turned on.
- **chess.js** for legality and SAN parsing.
- **Openings as typed TS data files** (`src/data/openings/*.ts`): a tree of moves with per-move idea text, sideline branches, trap markers, plans. Shaped so an in-app editor could be added later.
- **Pipeline, with two stop points for the user's OK:**
  1. Design direction: `/impeccable init` → DESIGN.md; ui-ux-pro-max for palette, font pairing and motion presets; design-taste-frontend rules (one system, one or two memorable moments — the Trap gallery is the obvious one — quiet micro-interactions elsewhere).
  2. Figma: home/opening picker, Explore, Drill, Trap gallery, desktop + mobile; colours, type, spacing as Figma variables. **Stop: send link, wait for OK.** Then build from the Figma file's design context and variables.
  3. Meshy: one matching low-poly chess set (K, Q, R, B, N, P) as GLB with small polygon counts and textures. **Stop: show the knight preview first, wait for OK.** Soft studio lighting, smooth piece moves.
  4. Canva once the app looks final: app icon/favicon, 1200×630 share image, one printable cheat-sheet PDF per opening (main line + key traps), exported into the project.
- **Quality gates:** `npx impeccable detect` on source and dev-server URL; review in Chrome with the Impeccable extension; impeccable-finish-reviewer and impeccable-motion-reviewer agents; chess.js test playing every line; 3D performance check and 2D-without-WebGL check.

## Language and hosting (decided)

- All UI text, explanations and cheat sheets in **English**.
- It must be usable on the user's **phone**: built as a static site and hosted (GitHub Pages or similar), installable as a PWA with offline support. Progress is stored per device (no sync).

## Constraints

- Meshy generation costs credits; the knight preview gates the other five pieces. Builder's call: at most 3 knight attempts; if none is right, fall back to a code-built low-poly set (lathe geometry) in the same style.
- The Impeccable Chrome extension check needs the user's Chrome with the extension installed.
- No server: all state in localStorage, so progress is per-browser.

## Left to the builder

Exact SRS intervals, file layout, animation durations within the chosen motion presets, camera paths for each trap, how many traps per opening (at least one per gambit), and wording of explanations within the one-sentence rule.

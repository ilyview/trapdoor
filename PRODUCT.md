# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Delegated: Vite + TypeScript, no UI framework; chess.js for legality; three.js (lazy-loaded) for the 3D board; custom SVG board for 2D. Static site, installable PWA, hosted on GitHub Pages so it runs on the user's phone. Chosen for smallest bundle and full control of motion.

## Users
One player: under 1000 on chess.com (10-minute rapid), aiming for 3000 over a lifetime. Uses it on phone and computer for short daily practice sessions, and before/between real games.

## Product Purpose
Trapdoor teaches an aggressive, trap-heavy opening repertoire (6 openings for White, 5 for Black) until the player can play the lines from memory under a clock and recognise the traps in real games. Success: the player drills a few due lines daily in minutes, springs traps in real games, and the repertoire deepens as their rating grows.

## Positioning
Built for winning at club level, not for memorising grandmaster theory: short main lines, sidelines that low-rated opponents actually play, every move explained in one plain sentence, and the traps treated as the main event (the Gambit Room plays each punchline as a cinematic 3D sequence).

## Operating Context
Explore (step through a line with arrows and one-sentence ideas), Drill (play your colour from memory; hint, then answer; spaced repetition in localStorage), Gambit Room (trap gallery, cinematic 3D). 2D SVG board is the default for Drill; 3D board is optional. Printable one-page cheat sheet per opening.

## Capabilities and Constraints
- 12 openings: Accelerated London, Italian, Evans Gambit, Ruy Lopez, Halloween Gambit, Alien Gambit (Caro-Kann, B15), Bertin Gambit (C35) for White; Latvian Gambit, Caro-Kann, Sicilian Najdorf (advanced), Albin Countergambit, King's Indian for Black.
- All lines verified against Lichess/ECO and checked legal by chess.js.
- Halloween and Latvian are presented honestly as objectively unsound.
- No accounts, no server, no engine, no online play. Progress per device.
- Must work on a phone at 360 px wide, without WebGL in 2D, and respect prefers-reduced-motion.
- Lines live in typed data files; an in-app line editor may come later.

## Brand Commitments
- Name: **Trapdoor**. The trap gallery is called **the Gambit Room** (both names chosen by the user).
- Language: English.
- Direction from the user: premium, tactile, focused study tool; not a generic dashboard, not neon gamer style. 3D chess set generated in Meshy to match.

## Evidence on Hand
Lichess chess-openings dataset (ECO/name/moves). No testimonials, users, ratings data or stats exist; do not fabricate any.

## Product Principles
1. Win games at the player's level: traps and clean development before theory.
2. One plain sentence per move; never a theory dump.
3. Honest about unsound gambits; always show the refutation.
4. Practice is short and daily; the app shows what is due and gets out of the way.
5. The board is the hero; everything else is quiet.

## Accessibility & Inclusion
Keyboard move entry, tap-tap moves on touch, reduced-motion alternative for every animation, WCAG AA text contrast.

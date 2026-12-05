---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface brief: Trapdoor app (all screens)

Scope: the whole web app — Home/opening picker, Explore, Drill, Gambit Room; phone and desktop. Mode: Operate (Gambit Room carries the Experience moment).
Audience/job: one player (<1000 chess.com rapid, aiming for 3000) learning an aggressive repertoire in short daily sessions on phone and laptop.
Constraints: PRODUCT.md. 2D board default in Drill; 3D optional; reduced motion; no WebGL needed for 2D; 360 px phones.
Chosen direction: Limelight (decision comp: .impeccable/mocks/decision/hf-limelight.png, critique reference only — code-led).
Memorable moments: (1) the spotlight that follows the move being taught; (2) the Gambit Room punchline where the stage goes dark and the trap springs in 3D.
Unresolved: none. The 2D pieces are the Lichess "Cardinal" set, chosen by the user on 2026-12-04 for this free, non-commercial app, used under CC BY-NC-SA 4.0 and credited in CREDITS.md. The black-rim note no longer applies: Cardinal's black pieces carry their own light-grey outline (the stroke in public/pieces/b*.svg), so they read on the dark squares.

## Direction contract

THESIS: Every lesson is a magic trick performed on a dark stage: the board sits in shadow and one warm spotlight falls on the squares that matter right now. It refuses the category default of a flat slate UI with a green-and-cream board and equal-weight panels.

OWN-WORLD: Smoked-glass near-black stage (#0b0a0a → #24201d tonal steps, regions divided by tone, not borders), warm-white text, one muted gold (#f6d28a) for the primary action, the current move and progress; warm red (#ff7a6e) only for traps. Board in warm stone greys inside a softly lit frame. Geist for UI, Geist Mono for notation and labels. Annotations in one pure value (limelight white), never tinted.

STORY: The player sees what is due tonight and how long it takes, picks an opening, and the spotlight walks them through each move with one sentence of why; in Drill the light goes out until they find the move; in the Gambit Room the trap springs on a 3D stage. They leave knowing the line and wanting to spring it in a real game.

FIRST VIEWPORT: Desktop: left rail (openings grouped White/Black, each with a thin gold progress bar; "7 lines due · about 6 minutes" card at the bottom); centre stage with Explore/Drill/Gambit Room segmented tabs above the framed board under a radial spotlight on the last move's squares; the move ("4. Nxe5!?") in gold and its one-sentence idea below the board; right panel with ECO label, opening name, mono move list (current move gold-filled), red trap note, Back / Next (gold primary) at the bottom. Phone: board first at full width, idea and Next directly below, opening rail becomes a sheet, tabs at the bottom.

FORM: Operate shell with a named signature move — the spotlight: a soft radial light that moves (420 ms) to the squares of the move being taught or the square to find; everything else dims. Position on my list: rerolled hand, Limelight presented as a grounded direction in the rendered round. seed:f9afb5cc276b093d

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

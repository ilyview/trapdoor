---
name: Trapdoor
description: A phone-first chess-opening trainer performed on a dark stage, where one warm spotlight follows the move being taught.
world: "limelight"
colors:
  stage-0: "#0b0a0a"
  stage-1: "#121010"
  stage-2: "#1a1715"
  stage-3: "#24201d"
  stage-glow: "#2a231d"
  hairline: "rgba(255,255,255,0.08)"
  hairline-strong: "rgba(255,255,255,0.14)"
  text-primary: "#f1ece3"
  text-muted: "#a39888"
  text-faint: "#8f8579"
  gold: "#f6d28a"
  gold-deep: "#d9b46a"
  on-gold: "#0b0a0a"
  trap-text: "#ff7a6e"
  trap-text-soft: "#f0b4ae"
  trap-fill: "#d8443a"
  trap-tint: "rgba(216,68,58,0.1)"
  learning: "#9cc4b2"
  board-light: "#a1978c"
  board-dark: "#4d4640"
  board-frame: "#2d2824"
  board-spotlight: "rgba(255,230,170,0.3)"
  board-vignette: "rgba(8,6,5,0.55)"
  annotation: "#fff1cf"
  focus: "#f6d28a"
typography:
  label:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
    letterSpacing: "0.14em"
  small:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  body:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  row:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "22px"
  body-strong:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: "24px"
  idea:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: "27px"
  title:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: "28px"
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: "36px"
    letterSpacing: "-0.02em"
  move:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: "40px"
    letterSpacing: "-0.02em"
  notation:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "24px"
  notation-strong:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "24px"
  wordmark:
    fontFamily: "Geist Sans, Geist, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "24px"
    letterSpacing: "0.16em"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  xl: "22px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "16": "64px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.on-gold}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.lg}"
    padding: "12px 24px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "{colors.gold-deep}"
  button-secondary:
    backgroundColor: "{colors.stage-0}"
    textColor: "{colors.text-primary}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.lg}"
    padding: "12px 24px"
    height: "52px"
  button-secondary-hover:
    backgroundColor: "{colors.stage-2}"
  seg-tab:
    textColor: "{colors.text-muted}"
    typography: "{typography.small}"
    rounded: "{rounded.md}"
    padding: "8px 20px"
    height: "32px"
  seg-tab-active:
    backgroundColor: "{colors.text-primary}"
    textColor: "{colors.stage-0}"
    rounded: "{rounded.md}"
  opening-row:
    textColor: "{colors.text-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "48px"
  opening-row-current:
    backgroundColor: "{colors.stage-glow}"
    textColor: "{colors.text-primary}"
  move-cell:
    textColor: "{colors.text-muted}"
    typography: "{typography.notation}"
    rounded: "{rounded.sm}"
    padding: "3px 8px"
    height: "30px"
  move-cell-current:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.on-gold}"
    typography: "{typography.notation-strong}"
  trap-note:
    backgroundColor: "{colors.trap-tint}"
    textColor: "{colors.trap-text}"
    typography: "{typography.small}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  due-card:
    backgroundColor: "{colors.hairline}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "16px 20px"
  sheet:
    backgroundColor: "{colors.stage-1}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.xl}"
    padding: "8px 16px"
  switch-on:
    backgroundColor: "{colors.gold}"
    rounded: "{rounded.pill}"
    width: "44px"
    height: "26px"
---

# Design System: Trapdoor

## Overview

**Creative North Star: "The Limelight"**

Every lesson is a magic trick on a dark stage. The page is a smoked-glass near-black; the board sits in shadow; one warm spotlight falls on the squares that matter right now and everything else dims. The system is built so that light is the scarce resource: gold appears once per screen as the action or the current move, warm red appears only where a trap lives, and nothing else competes with the board.

The world is an Operate shell, not a marketing page. Density is calm and phone-first: the board is full width on a 360 px phone, with the move, its one-sentence idea and Next directly below; at 1024 px the shell becomes a left rail of openings, a centre stage with the framed board, and a right line panel. Regions are divided by tone (stage steps and hairline insets), never by drawn borders or cards-in-cards. The 3D Gambit Room carries the one cinematic moment: at the punchline the page itself goes dark and the trap springs.

The user-facing voice of the build is warm-white text on stone and smoke, Geist for reading, Geist Mono for notation and small labels. The chosen decision comp (`hf-limelight`) is a critique reference only; the code is the source of truth and wins where they differ.

**Key Characteristics:**
- Stage tones step from #0b0a0a to #24201d; depth is tonal, not outlined.
- One muted gold (#f6d28a) for the single primary action, the current move and progress.
- Warm red (#ff7a6e text, #d8443a fill) reserved for traps and mistakes.
- The signature move is the spotlight: a 420 ms pool of light that travels to the move's squares while the rest dims.
- Annotations (arrows, targets, hover) use one pure value, limelight white (#fff1cf), never tinted by colour.
- Reduced motion is honoured everywhere by zeroing the duration tokens.

## Colors

A warm, near-monochrome stage: smoked blacks, stone greys, one gold, one red.

### Primary
- **Limelight Gold** (#f6d28a): the one primary action per screen, the current move (fill and the large move heading), the active tab-bar mark, selection and hint ring, progress, the focus ring and the on switch. Hover steps to **Brass** (#d9b46a). Text on gold is **Stage Black** (#0b0a0a).

### Secondary
- **Trap Ember** (#ff7a6e text, #d8443a fill, 10% tint #d8443a at 0.1 alpha): only traps, refutations, mistakes and wrong-move flashes. **Trap Blush** (#f0b4ae) is the softened red for a mistaken move in a move list.

### Tertiary
- **Learning Sage** (#9cc4b2): defined as a token (`state-learning`) but not used by any shipped stylesheet. Mastered, learning and due all read as the one gold fill; do not rely on sage until a surface uses it.

### Neutral
- **Stage Black** (#0b0a0a) the page; **Stage 1** (#121010) the tab bar, sheet and column top; **Stage 2** (#1a1715) hover and raised rows; **Stage 3** (#24201d) hovered move cells and switch tracks; **Stage Glow** (#2a231d) the warm pool behind the board and the current opening row.
- **Warm White** (#f1ece3) primary text; **Stone Muted** (#a39888) secondary text; **Stone Faint** (#8f8579) labels, numbers and inactive tabs. All three pass AA on the stage tones.
- **Hairlines** (white at 8% and 14%) as inset 1 px outlines on quiet controls.
- **Board:** light squares **Pale Stone** (#a1978c), dark squares **Basalt** (#4d4640), frame **Smoked Frame** (#2d2824), spotlight pool (#ffe6aa at 0.3 alpha), dim mask (#080605 at 0.55 alpha).

### Named Rules
**The One Gold Rule.** Gold marks the single primary action or the current move on a screen, plus progress. If two things are gold, one of them is wrong.

**The Red Is a Trap Rule.** Red means a trap, refutation or error and nothing else. It is never decoration and never a button.

**The Pure Annotation Rule.** Arrows, target dots and hover washes are limelight white (#fff1cf) at varying opacity. Do not tint them per piece or per idea.

## Typography

**Display / UI Font:** Geist Sans (with Geist, system-ui, sans-serif)
**Notation / Label Font:** Geist Mono (with ui-monospace, monospace)

**Character:** Geist reads clean and slightly technical; Mono is reserved for what is literally notation or a small metadata label, which keeps chess text distinct from prose. Hierarchy comes from size, weight 400/500/600 and warm-white versus stone, not from extra families.

### Hierarchy
- **Move** (600, 36/40, -0.02em): the move being taught ("4. Nxe5!?"), in gold; the number in gold and a pending "?" in warm white during Drill.
- **Headline** (600, 30/36, -0.02em): the due count on the rail card.
- **Title** (600, 22/28, -0.01em): opening name, sheet title, Home due line.
- **Idea** (400, 18/27): the one-sentence reason for a move.
- **Body / Body-strong** (400 or 500, 16/24): reading text and buttons. Idea text is stepped back with a 30% mix toward Stone Muted unless it is the live prompt.
- **Row** (400, 15/22): rail opening names and trap captions.
- **Small** (400, 14/20): tab labels, notes, tags.
- **Notation / Notation-strong** (Mono, 400 or 600, 15/24): move lists and inline moves; tabular numerals.
- **Label** (Mono, 500, 12/16, 0.14em, uppercase): ECO and opening metadata, group headings in the rail.
- **Wordmark** (700, 20/24, 0.16em, uppercase): "Trapdoor" with a small gold tile mark.

### Named Rules
**The Mono Is Notation Rule.** Geist Mono is for moves, ECO codes and small system labels. Never for body copy or headings.

**The Balance Rule.** Titles use `text-wrap: balance` and explanations `text-wrap: pretty`; keep explanations to one plain sentence per move.

## Layout

Phone first at 360 px with a fixed 64 px bottom tab bar (Home, Explore, Drill, Gambit Room); the stage pads 12 px on Home and Explore and 20 px elsewhere. The board takes the tallest square that still keeps the header and teaching block in the first screen (`--explore-fit`, capped at 560 px). At 1024 px the tab bar disappears and the shell becomes a 290 px left rail (openings grouped White / Black, thin progress bars, a due card at the bottom), a centre stage with segmented Explore / Drill / Gambit Room tabs above the framed board, and a full-height right panel for the line. Opening selection on phone is a bottom sheet. Spacing follows a 4 px base scale (4, 8, 12, 16, 20, 24, 32, 40, 48, 64); breakpoints that matter are 1024 px (rail), 400 px (tight phones) and heights of 720 / 760 px (short phones, which tighten sticky Back / Next bars to 8 px gaps). Touch targets are 44 px minimum for rows and links and 52 px for buttons.

## Elevation & Depth

Tonal, with two deliberate light effects. Surfaces are flat and separated by stage tone steps and inset 1 px hairlines (`inset 0 0 0 1px` at 8 to 14% white); the rail and line panel use a smoked-glass gradient a touch lighter at the top. Real drop shadows are rare and always black-on-black: the board frame's long soft fall (`0 50px 100px #0b0a0a`) and the phone sheet's upward fall. Gold glow is allowed only as light, never as a shadow, for example the mastered-line pill and the hint ring.

### Named Rules
**The Light, Not Shadow Rule.** Depth is made by light pools (radial stage glow, spotlight, vignette) and tonal steps. No hard offset shadows, no coloured box shadows on cards.

**The Dark Falls Rule.** At the Gambit Room punchline the rail, tabs and tab bar drop to 40% brightness, secondary text drops to 40% opacity, a vignette closes on the board, and the 2D ring turns trap red.

## Shapes

Soft rounded rectangles with a graded set: 6 px for chips and move cells, 10 px for rows, tabs and notes, 14 px for buttons, cards and the segmented control, 22 px for the board frame (clamped) and sheet tops, full pill for tags, the due pill and the switch. The board frame is a 14 px (clamped 6 to 14 px) padded smoked rim around the squares, lit along its top edge. Interactive rows are bordered only by inset hairlines; the current opening row gets a glow gradient and a 25% brass inset line. Piece art is the Cardinal set (below), and the trapdoor mark is a small rounded gold tile (16 to 18 px, 4 px radius).

## Components

### Buttons
- **Shape:** 14 px radius, 52 px minimum height, 12 px by 24 px padding; label in body-strong.
- **Primary:** Limelight Gold fill, Stage Black text; hover Brass, active nudges down 1 px; a trailing arrow slides 2 px on hover. Exactly one per screen.
- **Secondary:** transparent with a strong hairline inset; hover fills Stage 2. When something is due on Home, Start drill is gold and Next move drops to secondary.
- **Disabled:** faint text, hairline inset, no fill.

### Segmented tabs and tab bar
- **Segmented (desktop):** a pill-ish 14 px container at 4% white; the active tab inverts to a warm-white fill with Stage Black text and weight 600.
- **Tab bar (phone):** opaque Stage 1, 64 px; the active tab shows a 28 by 3 px gold mark on top and warm-white text, others Stone Faint. A 12 px opaque band above it keeps scrolled content clear.

### Opening rows and rail
Rows are 48 px, 10 px radius, Row-size name, a mono "learned/total" count and an optional ADV chip, over a 3 px progress track (one gold fill for lines learned, deeper brass on the rail; the unlit remainder is the track). The current row is lit, others stepped back to a 50% mix toward muted. A due card ("7 lines due, about 6 minutes") sits at the bottom on white at 4% with a hairline.

### Move list
Mono cells in a number / white / black grid; the current move is a gold-filled cell with Stage Black text; trap origins carry a 6 px red dot; in the Gambit Room the punchline move stays gold with a red 1 px rim and mistakes read in Trap Blush.

### Trap note
10 px radius, red tint with a red inset line, a mono mark, a Trap Ember title and warm-white text. A shorter "trap ahead" pill appears on phones before a trap line.

### Board (signature)
SVG 2D board: Pale Stone and Basalt squares (a dark base with only the light squares drawn), tiny bold coordinates, Cardinal pieces with a soft piece shadow. The spotlight is a radial pool plus tinted squares that fade in place, with the pool and the moving piece travelling 420 ms and 280 ms respectively, and a dim mask over everything outside. In Drill the hint turns the lights out (dim stays on) and a gold ring marks the square to find. Selection is gold at 24%, legal targets are limelight white dots, captures a white ring. Wrong moves flash trap red for 400 ms; right moves pulse gold for 560 ms (a still flash under reduced motion). The 3D board (three.js, lazy loaded) uses the same tokens for its light and stage colours, AgX tone mapping, warm key and rim lights and a lights-out factor of 0.86.

### Opening sheet (phone)
A bottom sheet on Stage 1 with a 22 px top radius, a 36 by 4 px grip, a 72% Stage Black backdrop and an upward black fall.

### Switch
44 by 26 px pill; off is Stage 3 with a strong hairline and a muted thumb, on is gold with a Stage Black thumb that slides 18 px.

### Print cheat sheet (variant)
A4 print sheets use a light variant of the same world, outside the app theme: paper #ffffff with warm paper #f8f4ec, ink #1a1715, rule #e4dccf, print gold #a87b2c (soft #ead9b4) and print trap red #b3362c (soft #f6e4e1), Geist Sans and Mono, a gold header rule and the same gold tile mark. It is rendered by `scripts/render-cheatsheets.mjs` and does not feed the screen tokens.

### Brand
The app icon and share image masters live in `design/brand/` (`icon-master.png`, `og-master.png`), shipped as `public/icons/*` and `public/og.png`; theme colour is #0b0a0a.

## Do's and Don'ts

### Do:
- **Do** divide regions by tone (`stage-0` to `stage-3`) and inset hairlines, not borders or stacked cards.
- **Do** take every colour, space, radius, duration and type size from the generated tokens in `src/styles/tokens.css`; edit `design/figma-variables.json` and regenerate with `scripts/gen-tokens.mjs`.
- **Do** keep one gold element as the action or current move per screen, and one idea sentence per move.
- **Do** move the spotlight (420 ms, `cubic-bezier(0.2,0,0,1)`) to the squares of the move or the square to find; dim the rest.
- **Do** give every animation a reduced-motion state (the duration tokens collapse to 0 ms; Gambit Room holds become 0 and the screen steps by hand).
- **Do** credit the Cardinal pieces and keep the app free and non-commercial while they ship (below).

### Don't:
- **Don't** use a flat slate UI with a green-and-cream board or equal-weight panels.
- **Don't** colour annotations; they stay limelight white.
- **Don't** use red for anything but traps, refutations and mistakes.
- **Don't** add hard offset shadows, neon, or a generic dashboard look (PRODUCT.md: premium, tactile, focused; not neon-gamer).
- **Don't** introduce another accent colour, a second display family or icon-font glyphs.
- **Don't** monetise or relicense. The 2D pieces are the Lichess **Cardinal** set by sadsnake1 under CC BY-NC-SA 4.0, shipped unchanged in `public/pieces/*.svg` (black pieces carry their own light-grey outline so they read on Basalt) and credited in `CREDITS.md`. Trapdoor must stay non-commercial while Cardinal is used; the piece files stay under that licence. The 3D set is Poly Haven CC0.

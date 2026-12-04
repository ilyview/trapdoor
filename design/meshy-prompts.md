# Meshy prompts — Trapdoor 3D chess set

Used for the Gambit Room 3D stage (Task 3 / Task 13). One shared style so all six pieces read as one set.

## Shared style (append to every piece)

> Staunton-style chess piece, clean low-poly sculpt with smooth bevelled facets, compact solid base with a single ring
> moulding. Material: matte warm ivory stone (light set) or smoked dark walnut-black stone (dark set) with a soft satin
> sheen, subtle edge highlights, no text, no engraving, no gold trim, no glossy plastic, no noise or dirt. Centred,
> upright, single object, no pedestal, no background props.

Why: the app is a dark stage lit by one warm spotlight (Limelight). Matte, faceted forms catch that light in clean planes;
glossy or detailed sculpts turn into noise at board size (≈60 px per square on a laptop).

## Budget (from the plan)

- ≤ 5,000 triangles per piece (pawn ≤ 2,000), texture ≤ 512 px, total ≤ 1.5 MB for all six GLBs.
- Generated once in the light material; the dark set is the same mesh with a material swap in three.js
  (base colour #2a2420, roughness 0.55), so we pay for six models, not twelve.

## Piece prompts

| Piece | Prompt (followed by the shared style) |
|---|---|
| Knight | A chess knight: proud horse head and neck with a short carved mane, ears forward, open nostril, chest flowing into the base. |
| King | A chess king: tall tapered body, crown collar, small cross finial on top. |
| Queen | A chess queen: tall slender body, coronet of eight small rounded points, small ball finial. |
| Rook | A chess rook: sturdy cylindrical tower with four square crenellations on top. |
| Bishop | A chess bishop: slim body, mitre head with a single diagonal slit, small ball finial. |
| Pawn | A chess pawn: short body, round ball head on a collar. |

## Settings

- Route: text-to-3d preview → refine (texture, PBR off — we drive material in three.js) → remesh to the triangle budget.
- Formats: GLB only.
- Attempts: at most 3 for the knight; if none is approved, fall back to the lathe set in Task 13.

## Log

- 2026-12-04: signed in (balance 100). Knight preview submit refused: HTTP 402 plan_upgrade_required — the free plan can no longer create tasks. No credits spent. Waiting on the user: pay for a plan, or use a free fallback.
- 2026-12-04: user chose the free Poly Haven "Chess Set" (CC0) instead of a paid Meshy plan. Built `public/models/pieces.glb`
  (520 KB): 12 nodes wK…bP, base at y=0, centred; tris K 4172, Q 2940, R 2976, B 2924, N 2662, P 1640; 6 textures at 512 px WebP;
  meshopt-compressed (three.js needs `MeshoptDecoder`). Preview: `design/knight-preview.jpg`. Awaiting user OK.
- 2026-12-04: user found the Poly Haven knight "too creepy" (realistic face + dark lighting). Replaced with a procedural
  modern set (`design/3d/pieces3d.js`: lathe K/Q/R/B/P, extruded faceless knight, matte ivory / smoked black) and brighter
  three-point lighting. Previews: `design/set-preview.jpg`, `design/knight-preview-modern.jpg`. Awaiting user OK.
- 2026-12-04: user asked for changes to the code-built set (knight, other pieces, lighting) and asked about Blender.
  Using local Blender 5.3 headless (no MCP). Back to the Poly Haven set; knights softened in Blender (merge doubles,
  Laplacian smooth on the head ×14, normal map removed on knights), studio three-area-light render.
  Script `design/3d/render_set.py`; previews `design/set-preview-v3.png`, `design/knight-preview-v3.png`. Awaiting OK.

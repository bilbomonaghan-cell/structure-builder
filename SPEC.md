# Structure Builder — Project Spec

**Last updated:** 2026-05-02  
**Status:** Requirements gathering → Planning

---

## What It Is

An AI-powered 3D structural modeling tool for mocking up houses, sheds, and backyard buildings. The primary input is natural language — you describe what you want and an AI agent builds it. The underlying model is granular (individual studs, plates, rafters) and fully represented as a JSON config that drives the 3D renderer.

---

## Core Interaction Flow

1. User describes the structure in plain language:  
   *"She shed in my backyard, red tin roof, 12x8 footprint, high pitched gable roof"*
2. AI agent interprets the description and generates a full JSON building config
3. Three.js renders the structure from the config — at full framing granularity (individual studs, plates, rafters)
4. User continues to modify via conversation:  
   *"Increase wall height from 9ft to 12ft"*  
   *"Change roof pitch to 32 degrees"*  
   *"Add a window on the south wall"*  
   *"Swap to a shed roof"*
5. User can also paste inspiration images — AI interprets style/features and applies them
6. Direct UI manipulation: click-select a cohesive unit ("all walls", "roof assembly", individual stud) and edit properties in a panel

---

## Building Model

### What gets modeled at granular level

Every element is an individual object in the JSON config:

- **Foundation / floor**: slab or pressure-treated skid
- **Wall framing**:
  - Bottom plate (single 2x4 or 2x6)
  - Top plate (double 2x4 or 2x6)
  - King studs, jack studs, cripple studs
  - Header above openings
  - Regular studs at 16" OC (default) or 24" OC
- **Roof framing**:
  - Ridge board
  - Common rafters
  - Collar ties
  - Fascia, sub-fascia
- **Sheathing layer**: OSB on walls and roof deck
- **Exterior finish**: siding material, roofing material (tin, shingles, metal)
- **Openings**: windows, doors (rough opening + framing)

### Default assumptions (AI fills these in unless specified)

| Property | Default |
|----------|---------|
| Wall framing | 2x4 |
| Stud spacing | 16" OC |
| Wall height | 8 ft |
| Roof type | Gable |
| Roof pitch | 6/12 (26.6°) |
| Sheathing | 7/16" OSB |
| Foundation | Skid (PT 4x4) |
| Unit system | Inches (default); AI interprets any syntax ("12ft", "12'", "144") |

---

## Layer Visibility System

**Deferred — not in v1.** Single 3D view only. All framing, sheathing, and exterior render together.

---

## JSON Config Schema (draft)

```json
{
  "meta": {
    "name": "Backyard She Shed",
    "created": "2026-05-02T00:00:00Z",
    "units": "imperial"
  },
  "building": {
    "footprint": { "width": 12, "depth": 8 },
    "walls": {
      "height": 9,
      "framing": "2x4",
      "spacing": 16,
      "members": [
        {
          "id": "stud-n-01",
          "type": "stud",
          "wall": "north",
          "position": { "x": 1.33, "y": 0, "z": 0 },
          "dimensions": { "width": 1.5, "height": 104.5, "depth": 3.5 },
          "material": "SPF lumber"
        }
        // ... all studs, plates, headers
      ]
    },
    "roof": {
      "label": "gable, 8/12 pitch",
      "framingSize": "2x6",
      "rafterSpacing": 16,
      "material": "red standing seam metal",
      "geometry": {
        "ridgeLine": [
          { "x": 0,   "y": 120, "z": 48 },
          { "x": 144, "y": 120, "z": 48 }
        ],
        "eavePoints": [
          { "x": 0,   "y": 96, "z": 0   },
          { "x": 144, "y": 96, "z": 0   },
          { "x": 0,   "y": 96, "z": 96  },
          { "x": 144, "y": 96, "z": 96  }
        ]
      }
    },
    "openings": [
      {
        "id": "window-south-01",
        "type": "window",
        "wall": "south",
        "roughOpening": { "width": 36, "height": 48 },
        "centerX": 72,
        "sillHeight": 36,
        "product": null
      }
    ],
    "foundation": {
      "type": "skid",
      "members": []
    }
  }
}
```

---

## AI Agent Behavior

- **Primary model**: Claude API (Anthropic) — parses natural language commands and generates config diffs
- **Input types**:
  - Text commands: "raise wall height to 12ft", "add a window centered on the east wall"
  - Inspiration images: dropped into the chat, AI extracts style/proportions and applies them
  - Product URLs (future iteration): Lowe's/Home Depot links — AI extracts dimensions, maps to correct opening type
- **Output**: A JSON patch (RFC 6902) or full config replacement applied to current state
- **Assumptions**: AI fills in all construction-code-reasonable defaults unless user specifies otherwise

---

## Tech Stack (decided)

| Layer | Choice | Reason |
|-------|--------|--------|
| Framework | React + Vite | Fast iteration, no SSR needed |
| 3D | React Three Fiber + Drei | Best-in-class Three.js abstraction |
| State | Zustand | Simple, JSON-friendly, no boilerplate |
| AI | Claude API (claude-3-5-sonnet) | Natural language → config transforms |
| UI | Tailwind CSS | Fast styling |
| Properties panel | Custom sidebar (not Leva) | More control over UX |
| Hosting | Vercel or GitHub Pages | Static deploy |

---

## Selection Model

Three levels of selection, toggled by click:

1. **Assembly** — "all walls", "roof assembly", "north wall framing" — edit as a unit
2. **Member** — individual stud, rafter, plate — edit dimensions, material, position
3. **Multi-select** — Shift+click to select multiple members

Selected item(s) show a properties panel in the sidebar with editable fields.

---

## Roof Geometry Approach

Roof type is **not an enum**. It is purely geometry — ridge vertices, eave vertices, rafter spacing. The AI translates any roof description ("lean-to", "gambrel", "hip", "saltbox", "shed") into the correct vertex positions. The geometry engine connects the dots.

This means any roof shape is supported without hardcoding anything.

---

## Architecture

### Two-level config

**Level 1 — Building spec** (what the AI generates and the user edits):
- Footprint, wall height, framing spec, stud spacing
- Roof geometry vertices + rafter spacing
- Opening list (windows/doors with position + rough opening size)

**Level 2 — Computed geometry** (what the engine derives):
- All stud positions (engine places them at `studSpacing` intervals, skips opening zones)
- All plate positions (bottom plate, double top plate)
- All header + king/jack stud positions around openings
- All rafter positions (connecting eave points to ridge line)

The AI only touches Level 1. The geometry engine owns Level 2.

### Geometry Engine responsibilities
1. `generateWallFraming(wallSpec, openings[])` → array of member positions
2. `generateRoofFraming(roofGeometry, rafterSpacing)` → array of rafter positions
3. `generateOpeningFraming(opening, wallHeight, framingSize)` → king studs, jack studs, header

### Rendering
- All members of the same cross-section (e.g. all 2x4s) rendered as **instanced meshes** — one draw call regardless of count
- Camera: orbital controls, no limits
- Selection: raycasting against member bounding boxes → highlights selected member + opens properties panel

---

## Implementation Plan

### Phase 1 — Project scaffold + 3D scene
- Vite + React + React Three Fiber + Drei + Zustand + Tailwind
- Orbital camera, grid floor
- Flat/unlit materials (MeshBasicMaterial) — no lighting needed, geometry is the focus
- Color coding by member type: studs (tan), plates (light wood), rafters (warm brown), openings (blue tint)
- Hardcoded test box to verify stack works
- localStorage save/load wired to Zustand store

### Phase 2 — Geometry engine + framing renderer
- Wall framing generator: studs, bottom plate, double top plate
- Basic gable roof: rafters from eave to ridge
- Instanced mesh rendering for all members
- Renders a real framed 12x8 shed from a hardcoded config

### Phase 3 — AI agent chat
- Chat sidebar: input + message history
- Claude API call with system prompt that knows the config schema
- Natural language → config patch (AI returns JSON diff)
- "Start from scratch" prompt: *"she shed 12x8, red tin roof, high pitch"* → full config generated
- Inspiration image support: attach image, AI extracts visual features

### Phase 4 — Direct selection + editing
- Raycasting click-select on any member or assembly
- Properties panel: shows selected item's config fields
- Inline editing: change a value, geometry updates live
- Shift+click multi-select, or click "north wall" to select assembly

### Phase 5 — Openings
- Windows and doors with correct rough opening framing
- King studs, jack studs, header, cripple studs
- AI places them from natural language: *"add a 36x48 window centered on the south wall"*

---

## Deferred to Later Iterations

- [ ] Product URL ingestion (Lowe's, Home Depot window/door/roofing links)
- [ ] Interior layout (furniture, fixtures)
- [ ] Multi-building / site layout (multiple structures on a plot)
- [ ] Export (STL, DXF, SVG floor plan, materials list)
- [ ] Save/load to file or account
- [ ] L-shape or non-rectangular footprints
- [ ] Electrical/plumbing rough-in
- [ ] Mobile / touch support

---

## Rendering Strategy

**Option A — Full granularity always** ✅ CHOSEN  
Every stud, plate, rafter rendered as its own geometry. Performance managed via **instanced meshes** (all members of the same cross-section share one draw call). A 12x8 shed ≈ 120 members; a full house ≈ 800-1200 — handles fine with instancing.

No layer toggling in v1. Everything visible simultaneously.

---

## Session Persistence

**localStorage** — auto-saves on every config change. Survives browser refresh. Cleared on explicit "New Project". Zero backend required.

---

## Open Questions

None — all decisions made. Ready to build.

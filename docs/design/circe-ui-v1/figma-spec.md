# Circe — Exact design handoff

Use this as the specification for the **latest design**, including the final logo spacing and the improved layer, slider, and mask feedback.

**Visual references:** <figma-node-link node-id="4:53">Graphite editor</figma-node-link> · <figma-node-link node-id="4:65">Paper editor</figma-node-link> · <figma-node-link node-id="4:66">Design system</figma-node-link>

All measurements are in **pixels**. Coordinates are relative to the application window’s top-left corner.

---

## 1. Product and visual rules

- **Product:** Circe, a desktop photo-effects editor.
- **Target window:** **1440 × 900**.
- **Composition:** canvas-first, with inset floating panels.
- **Style:** quiet, precise, warm, professional.
- **Themes:** Graphite and Paper, using identical structure and dimensions.
- **Avoid:** blue-black backgrounds, glassmorphism, decorative gradients, full-height docked sidebars, and generic dashboard styling.
- Separate surfaces primarily through tonal differences, not ubiquitous borders.
- Use coral for primary actions, active selections, active slider fills, and temporary mask visualization.

---

## 2. Color tokens

Collection: **Circe · Theme**

| Token | Graphite | Paper |
|---|---|---|
| `color/canvas` | `#1C1B19` | `#E7E4DE` |
| `color/panel` | `#282724` | `#F9F7F2` |
| `color/raised` | `#34322E` | `#EFEBE4` |
| `color/control` | `#403D37` | `#E4DFD6` |
| `color/text` | `#F4F0E8` | `#24221E` |
| `color/muted` | `#B4AFA5` | `#6C675E` |
| `color/quiet` | `#8F8A80` | `#746E64` |
| `color/line` | `#4A463F` | `#D7D1C6` |
| `color/accent` | `#FF6A3D` | `#FF6A3D` |
| `color/onAccent` | `#211B17` | `#211B17` |
| `color/selection` | `#59382B` | `#FFD9CC` |

### Token usage

- Workspace background: `canvas`
- Floating panels and dialogs: `panel`
- Expanded cards and standard controls: `raised`
- Secondary fills and inactive control details: `control`
- Main copy: `text`
- Secondary copy: `muted`
- Metadata and tertiary hints: `quiet`
- Grids and occasional outlines: `line`
- Text on coral: `onAccent` — **not white**

---

## 3. Foundations

### Spacing scale

**0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64**

Typical applications:

| Application | Value |
|---|---:|
| Window-edge inset | 8 |
| Stack/card gap | 8 |
| Control horizontal padding | 12 |
| Command-palette padding | 16 |
| Dialog padding | 24 |
| Dialog section gap | 20 |

### Corner radii

| Element | Radius |
|---|---:|
| Photo | 4 |
| Thumbnail and swatch details | 6 |
| Standard controls and buttons | 8 |
| Layer cards | 10 |
| Floating panels and dialogs | 14 |
| Empty-state drop area | 20 |
| Fully rounded pills | 999 |

### Shadows

All shadows use **0 spread**.

| Role | Offset X/Y | Blur | Color |
|---|---|---:|---|
| Standard floating panel | 0 / 4 | 16 | Black at 16% |
| Brush bar, toast, first-run hint | 0 / 4 | 16 | Black at 20% |
| Photo | 0 / 8 | 24 | Black at 20% |
| Dialog and command palette | 0 / 24 | 48 | Black at 28% |
| Standard focus glow | 0 / 0 | 8 | Coral at 12% |

Do not blur the background behind dialogs.

---

## 4. Typography

### Families

- Interface: **Inter**
- Numeric readouts: **Roboto Mono Regular**
- Logo: **Google Sans Flex ExtraBold**

### Named text styles

| Role | Weight | Size / line height | Tracking |
|---|---:|---|---:|
| Body | 400 | 13 / 20 | 0 |
| Label | 500 | 13 / 20 | 0 |
| Section | 600 | 10 / 16 | +1.3 |
| Title | 500 | 20 / 28 | 0 |
| Display | 500 | 32 / 40 | 0 |

Additional compact UI copy uses **10–12 px**, generally with a **20 px line height**. Layer-category metadata uses **9 px** in the current design.

Use uppercase for section/category labels, not ordinary field labels.

### Final logo

Reference: <figma-node-link node-id="11:418">Wordmark specification</figma-node-link>

Text: **`circe`**, lowercase.

| Property | Application | Display specimen |
|---|---:|---:|
| Font size | 20 | 120 |
| Weight | 800 | 800 |
| Line height | 26 | 156 |
| Letter spacing | **+0.1** | **+0.6** |
| Current bounds | 51 × 26 | 292 × 156 |

Font-axis settings:

- Width: **100**
- Slant: **0**
- Roundness: **0**
- Grade: **0**

Use `color/text`. Keep the logo monochrome.

**Do not use either earlier spacing treatment:** the original negative tracking or the wider intermediate +0.7 / +4.2 tracking.

---

## 5. Application layout

| Region | X | Y | Width | Height |
|---|---:|---:|---:|---:|
| Title bar | 8 | 8 | 1424 | 52 |
| Photo metadata | 64 | 98 | 1000 | 24 |
| Photo | 64 | 134 | 1000 | 666 |
| Collapsed left rail | 8 | 370 | 40 | 184 |
| Hero layer stack | 1120 | 76 | 312 | 798 |
| Bottom tool toolbar | 364 | 836 | 400 | 48 |
| Canvas status region | 64 | 852 | 480 | 24 |
| Performance status region | 824 | 852 | 240 | 24 |

The bottom toolbar is centered beneath the **photo workspace**, not the full window.

### Title bar

Horizontal layout, vertically centered:

- Horizontal padding: **12**
- Gap: **8**
- Order: logo → slash → project name/disclosure → save status → undo → redo → zoom → compare → export
- Save-status region consumes remaining horizontal space.

Control sizes:

- Icon target: **32 × 32**
- Zoom: **84 × 32**
- Compare: **138 × 32**
- Export: **104 × 32**
- Displayed zoom: **75%**

### Icons

- Outline style, typically **1.5 px stroke**
- Standard glyph: **18 px** inside a 32 px target
- Layer eye: **14 px**
- Layer lock: **12 px**
- Active tool: `selection` background with `accent` glyph

### Photo

- Desert landscape, no people
- Fill mode: **Fill**, not stretched
- Actual placeholder asset: **1264 × 848**
- Displayed 6000 × 4000 metadata is demonstration content, not the placeholder’s real resolution

---

## 6. Layer stack

- Panel width: **312**
- Panel padding: **8**
- Vertical gap: **8**
- Card width: **296**
- Card padding: **8**
- Inner control width: **280**
- Card radius: **10**
- Expanded card background: `raised`

### Hero layer order

1. Film grain — expanded
2. Bloom
3. Curves
4. Vignette
5. Original

This means **four effects plus one source layer**.

### Hero dimensions

| Element | Size |
|---|---|
| Stack heading | 296 × 36 |
| Add-effect action | 296 × 36 |
| Expanded Film grain card | 296 × 366 |
| Collapsed card | 296 × 64 |
| Layer header | 280 × 48 |
| Effect thumbnail | 36 × 40 |
| Footer | 296 × 32 |

Denser effect views use **40 px headers** and **32 × 32 thumbnails**.

### Reorder grip

- Target: **12 × 24**
- Six **2 px dots**, arranged 2 × 3
- Default: hidden dots
- Hover/focus: visible dots
- Active: coral
- Disabled: reduced visibility

---

## 7. Shared controls

Standard row:

- Size: **280 × 40**
- Radius: **8**
- Horizontal padding: **12**
- Gap: **8**
- Label: Inter 13
- Numeric value: Roboto Mono 13
- Unit: generally 11, quiet

### Scrub slider

- Whole row is the scrub target.
- Filled area sits behind the label.
- Value and unit sit at the right.
- Intended typed-entry action: double-click the value.
- Intended fine adjustment: hold Shift.

Current active example:

| Property | Value |
|---|---|
| Amount | 32% |
| Default | 20% |
| Delta | +12 percentage points |
| Fill width | 89.6 of 280 |
| Default notch | 1 × 8 |
| Notch position | X 56, Y 30 |
| Feedback row | 280 × 18 |

Feedback appears immediately below Amount:

**Default 20% · Δ +12 pts · ⇧ Fine**

### Other controls

| Control | Specification |
|---|---|
| Switch | 32 × 20 track, 14 px thumb, 3 px padding |
| Dropdown | Label left; selected value and chevron right |
| Segmented control | 280 × 40 outer; 4 px padding/gap; two 134 × 32 segments |
| Color field | 24 × 24 swatch, radius 6; hex and opacity |
| Line-segment readout | 280 × 88 |
| Image-picker group | 280 × 128 |
| Image-picker drop tile | 280 × 100 |

### States

Each control family has **Default, Hover, Active, Focus, Disabled** variants.

- Default: generally `raised`
- Hover: generally `control`
- Active: coral where appropriate
- Standard focus: **1.5 px coral outline**, soft glow
- Compound-control focus examples: **1 px coral outline**
- Disabled: **35% overall opacity**

---

## 8. Effect states

### Film grain

- Amount: **32%**
- Grain size: **1.6 px**
- Roughness: **48%**
- Monochrome: **On**
- Blend: **Soft light**
- Hero mask state: **No mask**

### Curves

Reference: <figma-node-link node-id="4:55">Curves view</figma-node-link>

- Component: **280 × 312**
- Channels: RGB, R, G, B
- Selected channel: RGB
- Graph: **280 × 200**, radius **8**
- Histogram behind spline
- Quarter-grid divisions
- Four visible handles, **7 px diameter**
- Selected readout: **In 136 / Out 154**
- Coordinate fields: **136 × 32** each
- Reset Channel action
- Toast: **264 × 40**, position **432, 772**
- Toast copy: “Red channel reset” with Undo

### Vignette

Reference: <figma-node-link node-id="4:56">Vignette view</figma-node-link>

- Amount: **−42%**
- Feather: **72%**
- Position-pad group: **280 × 216**
- Square pad: **180 × 180**, radius **10**
- Grid spacing: **45**
- Crosshair arms: **32**
- Handle: **10 px**
- Position: **X 50.0% / Y 50.0%**
- Include Center action

### ASCII Art

Reference: <figma-node-group-link node-ids="4:57,4:58">ASCII states</figma-node-group-link>

- Character set: **Classic / 10**
- Cell size: **10 px**
- Mode: **Luminance**
- Foreground: **#F4F0E8**
- Opacity: **100%**

Conditional layout:

- Background Off: omit Background blur.
- Background On: insert **Background blur 8 px** immediately below the switch.

---

## 9. Mask painting

Reference: <figma-node-link node-id="4:59">Mask view</figma-node-link>

### Brush bar

- Position: **292, 154**
- Size: **528 × 48**
- Radius: **14**
- Padding: **12**
- Gap: **8**
- Size: **120 px**
- Hardness: **40%**
- Flow: **80%**

### Cursor and overlay

- Cursor: **120 × 120**, at **575, 428**
- Outline: **1.2 px warm white**
- Center dot: **4 px**
- Overlay: coral at **30% opacity**
- Overlay badge: **178 × 32**, at **84, 154**
- Shortcut cue: **O**
- Mask thumbnail: **64 × 44**
- Thumbnail row: **280 × 56**
- Black hides; white reveals.
- Thumbnail and overlay must depict the same painted area.

### Mask actions

Order:

**Add → Paint → Isolate → Invert → Enable → Apply → Delete**

- Targets: **32 × 32**
- Paint selected
- Density: **100%**
- Feather: **12 px**
- Reveal / Hide selector; Reveal selected
- Compound mask-control group: **280 × 200**

---

## 10. Command palette

Reference: <figma-node-link node-id="4:54">Command palette</figma-node-link>

- Position: **384, 140**
- Size: **672 × 596**
- Radius: **14**
- Padding: **16**
- Section gap: **16**
- Search: **640 × 48**, radius **10**
- Category row: **640 × 32**
- Result row: **640 × 64**
- Result gap: **4**
- Preview: **64 × 48**, radius **6**
- Backdrop: `canvas` at **52%**, below title bar

Categories:

**All, Tone, Light, Focus, Texture, Text, Pixel, Composite**

Visible suggestions:

**Film grain, Bloom, Halftone, ASCII Art, Gradient map**

Intended keyboard controls:

- ⌘ K or +: open
- ↑ / ↓: navigate
- Enter: add
- Esc: dismiss

---

## 11. Empty state and dialogs

### Empty state

Reference: <figma-node-link node-id="4:60">Empty state</figma-node-link>

- Drop area: **400, 228, 640 × 348**
- Radius: **20**
- Padding: **40**
- Gap: **16**
- Outline: **1 px**, `line`, dash pattern **6 / 6**
- Heading: “A photo. A little alchemy.”
- Action: Open image
- Shortcut: ⌘ O

First-run hint:

- Bounds: **24, 740, 348 × 136**
- Radius: **14**
- Padding: **20**
- Step: **1 / 3**
- Actions: Skip tour / Got it

### Shared dialog treatment

- Radius: **14**
- Padding: **24**
- Section gap: **20**
- Surface: `panel`
- Backdrop: full-window `canvas` at **62%**
- No backdrop blur

| Dialog | Position | Size |
|---|---|---|
| <figma-node-link node-id="4:61">New project</figma-node-link> | 456, 196 | 528 × 508 |
| <figma-node-link node-id="4:62">Preset manager</figma-node-link> | 288, 161 | 864 × 578 |
| <figma-node-link node-id="4:63">Keyboard shortcuts</figma-node-link> | 368, 114 | 704 × 672 |
| <figma-node-link node-id="4:64">Export</figma-node-link> | 296, 144 | 848 × 612 |

**New project**
- Name: Untitled 01
- Name input: 480 × 44, focused
- Image drop area: 480 × 136
- Cancel / Create project

**Preset manager**
- Tabs: My presets 12 / Built-in 24 / Favorites
- Search: 816 × 40
- Three cards: 261 × 252, gap 16
- Preview: 245 × 156
- Presets: Dune study, Soft cinema, Silver gelatin
- Dune study selected

**Keyboard shortcuts**
- Transform: V
- Mask paint: B
- Zoom: Z
- Add effect: ⌘ K
- Assigning B to comparison is an intentional conflict.
- Actions: Keep existing / Reassign B

**Export**
- Preview column: 336 × 436
- Settings column: 440 × 436
- Gap: 24
- Name: painted-desert.png
- Format: PNG, 16-bit
- Color space: sRGB
- Dimensions: 6000 × 4000
- Scale: 100%
- Embed color profile: On
- Estimated-size copy: 38.4 MB

---

## 12. Implementation boundaries

Preserve these rules:

1. Keep the editor canvas-first.
2. Expand controls inside their layer cards; do not create a separate inspector.
3. Keep the same geometry across themes.
4. Keep brush controls near the canvas.
5. Use layout systems for panels, rows, cards, and dialogs.
6. Keep numeric readouts tabular.
7. Do not add the later proposed A/B snapshots, pinned effects, descriptive undo, or quick-export presets yet.

**Important:** the design contains static states. It does not define GPU algorithms, complete parameter ranges, animation timing, responsive layouts below 1440 × 900, or actual performance calculations.

The histogram, curve, ASCII rendering, effect counts, “12 ms,” and export-size estimate are illustrative—not validated processing results.
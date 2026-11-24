# Circe UI v1 Design Tokens & Exact Design Handoff Specification

> Single source of truth for the Circe UI desktop photo-effects editor.
> Synthesized from the official **Circe — Exact design handoff** and lossless Figma frame review.
> Reference frames located in: `docs/design/circe-ui-v1/frames/`
> Reproducible pixel sampling & contrast verification script: `scripts/sample_circe_tokens.py`

---

## 1. Frame Inventory & Proof of Review

Every frame exported from Figma was inspected, read, and verified against the design system rules.

| Frame File Name | Description & Visible UI Elements |
| :--- | :--- |
| `01 · Editor — Film grain.png` | Primary dark-theme workspace (Graphite). Shows floating top navigation bar (1424 × 52), canvas with viewport framing (1000 × 666 at 64, 134), right floating unified hero layer stack (312 × 798 at 1120, 76) with `Film grain` expanded, scrub sliders (`Amount` 32% with delta `Default 20% · Δ +12 pts · ⇧ Fine`, `Grain size` 1.6 px, `Roughness` 48%), monochrome switch (On), blend mode dropdown (`Soft light`), collapsed cards (Bloom, Curves, Vignette, Original), and centered bottom floating transform toolbar (400 × 48 at 364, 836). |
| `02 · Add an effect.png` | Centered command palette modal overlay (672 × 596 at 384, 140 over `canvas` at 52% opacity), search field (640 × 48), category filter pills (`All`, `Tone`, `Light`, `Focus`, `Texture`, `Text`, `Pixel`, `Composite`), suggested effect list with rich thumbnails (64 × 48) and descriptions, and keyboard cues (`↑ ↓ Navigate`, `↵ Add effect`, `esc`). |
| `03 · Curves.png` | Tone Curves effect inspector state. Shows 280 × 312 component with 280 × 200 curve graph (radius 8), background histogram, quarter-grid divisions, 4 visible 7px handles, segmented channel selector (`RGB`, `R`, `G`, `B`), input/output fields (`In 136`, `Out 154` at 136 × 32 each), Reset Channel action, and floating undo toast (264 × 40 at 432, 772: `Red channel reset · Undo`). |
| `04 · Vignette.png` | Focus & Vignette inspector state. Shows 280 × 216 group with 180 × 180 square pad (radius 10, grid spacing 45, crosshair arms 32, handle 10px), position readout (`X 50.0% / Y 50.0% · Center`), `Amount` (-42%) scrub row, and `Feather` (72%) slider. |
| `05a · ASCII — Background off.png` | Monospace character matrix rendered directly on dark canvas. Shows character set selector (`Classic / 10`), cell size (10 px), segmented mode (`Luminance` / `Color`), foreground color swatch (`#F4F0E8` 100%), and background blur omitted when background is Off. |
| `05b · ASCII — Background on.png` | ASCII Art effect with background photo blend toggled On. Conditionally inserts `Background blur 8 px` scrub row immediately below switch, with live layer thumbnail rendering. |
| `06 · Mask painting.png` | Full-screen mask painting mode. Floating brush settings bar (528 × 48 at 292, 154: `Size 120 px`, `Hardness 40%`, `Flow 80%`), cursor (120 × 120 at 575, 428 with 1.2px warm white outline and 4px center dot), painted coral overlay at 30% opacity, overlay badge (178 × 32 at 84, 154: `Overlay on · O`), and compound mask controls (280 × 200: Add, Paint, Isolate, Invert, Enable, Apply, Delete). |
| `07 · Empty & first run.png` | First-run and empty canvas state. Centered dashed drag-and-drop area (640 × 348 at 400, 228, radius 20, 1px `line` dashed 6/6: `A photo. A little alchemy.`), `Open image` coral button with `⌘ O` badge, and floating onboarding tour card (348 × 136 at 24, 740, step `1 / 3`: `Your first edit`). |
| `08a · New project.png` | New project modal dialog (528 × 508 at 456, 196, radius 14, over `canvas` at 62% backdrop). Project name input (480 × 44, focused), image drop area (480 × 136), `Use image name as project title` toggle, and `Cancel` / `Create project` coral button. |
| `08b · Preset manager.png` | Preset library manager modal (864 × 578 at 288, 161). Tabs (`My presets 12`, `Built-in 24`, `Favorites`), search bar (816 × 40), 3 preset cards (261 × 252, gap 16) with 245 × 156 previews (`Dune study` selected, `Soft cinema`, `Silver gelatin`), `Import presets...`, and `Apply preset` primary button. |
| `08c · Keyboard shortcuts.png` | Keyboard shortcuts cheat sheet and remapping modal (704 × 672 at 368, 114). Lists `Transform (V)`, `Mask paint (B)`, `Zoom (Z)`, `Add effect (⌘ K)`, with inline conflict detection warning (`B is already assigned to Mask paint`), and `Keep existing` / `Reassign B` actions. |
| `08d · Export.png` | Final export modal dialog (848 × 612 at 296, 144). Two-column layout (preview 336 × 436, settings 440 × 436, gap 24): filename (`painted-desert.png`), format (`PNG 16-bit`), color space (`sRGB`), dimensions (`6000 × 4000`), scale (`100%`), `Embed color profile` switch, estimated size copy (`38.4 MB`), and `Export image ↗` coral button. |
| `09 · Paper theme.png` | Complete light-theme workspace (Paper). Demonstrates light-palette parity across all surfaces: warm paper canvas (`#E7E4DE`), floating panel (`#F9F7F2`), raised cards (`#EFEBE4`), control fills (`#E4DFD6`), dark text (`#24221E`), muted text (`#6C675E`), and coral accent button (`#FF6A3D`). |
| `10 · Circe — System & style guide.png` | Comprehensive foundational design system and style guide. Displays full color ramps, 4px rhythm, 8px inset layout rules, 5-state component matrix (Default, Hover, Active, Focus, Disabled) for all 10 core controls, interaction language rules, system notes, elevation rules, optically spaced wordmark `circe`, and mask feedback specifications. |

---

## 2. Color Tokens (Collection: Circe · Theme)

The exact Figma color token variables for the two themes (Graphite and Paper):

| Token Name (Figma Variable) | Proposed CSS Custom Property | Graphite (Dark) | Paper (Light) | Role / Usage in Circe UI | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color/canvas` | `--circe-bg-canvas` | `#1C1B19` | `#E7E4DE` | Workspace canvas background | Exact Handoff |
| `color/panel` | `--circe-bg-panel` | `#282724` | `#F9F7F2` | Floating panels, inspector, title bar, dialogs | Exact Handoff |
| `color/raised` | `--circe-bg-raised` | `#34322E` | `#EFEBE4` | Expanded cards, standard controls, default fills | Exact Handoff |
| `color/control` | `--circe-bg-control` | `#403D37` | `#E4DFD6` | Secondary fills, scrub slider hover, inactive control details | Exact Handoff |
| `color/text` | `--circe-text-primary` | `#F4F0E8` | `#24221E` | Main copy, high-contrast labels, active values | Exact Handoff |
| `color/muted` | `--circe-text-muted` | `#B4AFA5` | `#6C675E` | Secondary copy, units, scrub delta feedback | Exact Handoff |
| `color/quiet` | `--circe-text-quiet` | `#8F8A80` | `#746E64` | Metadata, tertiary hints, shortcuts (`⌘ O`) | Exact Handoff |
| `color/line` | `--circe-border-line` | `#4A463F` | `#D7D1C6` | Grids, card dividers, empty-state dashed outline | Exact Handoff |
| `color/accent` | `--circe-accent` | `#FF6A3D` | `#FF6A3D` | Primary actions, active selections, active scrub fills, live mask | Exact Handoff |
| `color/onAccent` | `--circe-text-on-accent`| `#211B17` | `#211B17` | **Text on coral buttons** — NEVER WHITE | Exact Handoff |
| `color/selection` | `--circe-selection` | `#59382B` | `#FFD9CC` | Active tool indicator, card selection tint | Exact Handoff |

### Additional Interactive, Canvas & Status Tokens

| Token Name | Graphite | Paper | Determination | Role / Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--circe-canvas-backdrop` | `#181818` | `#D8D8D8` | Proposed Setting | Neutral achromatic surround for photo area, separate from warm panel chrome. Flagged as user setting. |
| `--circe-canvas-backdrop-dark` | `#101010` | `#101010` | Proposed Setting | Optional Studio Neutral Black surround |
| `--circe-canvas-backdrop-mid` | `#222222` | `#808080` | Proposed Setting | Optional 18% Neutral Gray surround |
| `--circe-status-error` | `#EF4444` | `#DC2626` | In frames (08c) | Conflict warnings, destructive actions |
| `--circe-status-warning` | `#F59E0B` | `#D97706` | Proposed | Caution alerts |
| `--circe-status-success` | `#10B981` | `#059669` | In frames | "All effects up to date" indicator |
| `--circe-status-conflict-bg` | `rgba(239, 68, 68, 0.12)` | `rgba(220, 38, 38, 0.10)` | In frames (08c) | Keyboard shortcut conflict callout box |
| `--circe-z-canvas` | `0` | `0` | Proposed Scale | Base photo canvas layer |
| `--circe-z-overlay` | `10` | `10` | Proposed Scale | Overlays (Transform/Crop/Brush bar) mounting outside canvas |
| `--circe-z-panel` | `20` | `20` | Proposed Scale | Floating panels (Layers, left rail, bottom bar, title bar) |
| `--circe-z-popover` | `30` | `30` | Proposed Scale | Dropdowns, menus, popovers |
| `--circe-z-modal` | `40` | `40` | Proposed Scale | Modal dialogs (New Project, Preset Manager, Export) |
| `--circe-z-toast` | `50` | `50` | Proposed Scale | Floating undo toasts (e.g. at 432, 772) |
| `--circe-duration-fast` | `120ms` | `120ms` | Proposed Scale | Button click, toggle flick, hover highlight |
| `--circe-duration-normal`| `200ms` | `200ms` | Proposed Scale | Panel expand/collapse, dialog open |
| `--circe-duration-slow` | `320ms` | `320ms` | Proposed Scale | Theme switch cross-fade |
| `--circe-ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` | Proposed Scale | Natural deceleration curve |

---

## 3. Contrast Ratios & Accessibility Governance

Calculated using relative luminance under WCAG 2.1 ($L_1 + 0.05 / L_2 + 0.05$):
- **Normal text requirement**: $\ge 4.5:1$ (AA)
- **UI components and graphic elements**: $\ge 3.0:1$ (AA)

### A. Graphite Theme (Dark) Contrast Audit

| Foreground Element | Background Surface | Contrast Ratio | WCAG AA Req. | Status | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color/text` (`#F4F0E8`) | `color/panel` (`#282724`) | **13.14:1** | 4.5:1 | **PASS** | Exceptional readability (AAA) |
| `color/text` (`#F4F0E8`) | `color/raised` (`#34322E`) | **11.25:1** | 4.5:1 | **PASS** | AAA |
| `color/text` (`#F4F0E8`) | `color/control` (`#403D37`) | **9.52:1** | 4.5:1 | **PASS** | AAA |
| `color/muted` (`#B4AFA5`) | `color/panel` (`#282724`) | **6.84:1** | 4.5:1 | **PASS** | AA |
| `color/muted` (`#B4AFA5`) | `color/raised` (`#34322E`) | **5.86:1** | 4.5:1 | **PASS** | AA |
| `color/muted` (`#B4AFA5`) | `color/control` (`#403D37`) | **4.95:1** | 4.5:1 | **PASS** | AA |
| `color/quiet` (`#8F8A80`) | `color/panel` (`#282724`) | **4.52:1** | 4.5:1 | **PASS** | AA boundary |
| `color/accent` (`#FF6A3D`) | `color/panel` (`#282724`) [UI] | **5.25:1** | 3.0:1 | **PASS** | UI components |
| `color/accent` (`#FF6A3D`) | `color/raised` (`#34322E`) [UI] | **4.50:1** | 3.0:1 | **PASS** | UI components |
| `color/onAccent` (`#211B17`)| `color/accent` (`#FF6A3D`) | **6.01:1** | 4.5:1 | **PASS** | **Exact handoff passes AA** |
| *White text (`#FFFFFF`)* | `color/accent` (`#FF6A3D`) | *2.85:1* | 4.5:1 | *FAIL* | Proves why onAccent is `#211B17` |

---

### B. Paper Theme (Light) Contrast Audit

| Foreground Element | Background Surface | Contrast Ratio | WCAG AA Req. | Status | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color/text` (`#24221E`) | `color/panel` (`#F9F7F2`) | **14.83:1** | 4.5:1 | **PASS** | AAA |
| `color/text` (`#24221E`) | `color/raised` (`#EFEBE4`) | **13.36:1** | 4.5:1 | **PASS** | AAA |
| `color/text` (`#24221E`) | `color/control` (`#E4DFD6`) | **11.97:1** | 4.5:1 | **PASS** | AAA |
| `color/muted` (`#6C675E`) | `color/panel` (`#F9F7F2`) | **5.38:1** | 4.5:1 | **PASS** | **Exact handoff `#6C675E` passes AA** |
| `color/muted` (`#6C675E`) | `color/raised` (`#EFEBE4`) | **4.85:1** | 4.5:1 | **PASS** | **Exact handoff `#6C675E` passes AA** |
| `color/muted` (`#6C675E`) | `color/control` (`#E4DFD6`) | **4.35:1** | 4.5:1 | *Near AA* | Passes large text (3:1); adjust to `#666158` for 4.5:1 on control |
| `color/quiet` (`#746E64`) | `color/panel` (`#F9F7F2`) | **4.65:1** | 4.5:1 | **PASS** | Passes AA on panel |
| `color/accent` (`#FF6A3D`) | `color/panel` (`#F9F7F2`) [UI] | **2.66:1** | 3.0:1 | *Border* | On light panel, use `color/selection` (`#FFD9CC`) fill with `line` or `#D94D20` for 3:1 |
| `color/onAccent` (`#211B17`)| `color/accent` (`#FF6A3D`) | **6.01:1** | 4.5:1 | **PASS** | **Exact handoff passes AA** |

---

## 4. Spacing, Radii, Shadows & Window Geometry

### Spacing Scale
**0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px**
- Window-edge inset: **8 px**
- Stack / card gap: **8 px**
- Control horizontal padding: **12 px**
- Command palette padding: **16 px**
- Dialog padding: **24 px**
- Dialog section gap: **20 px**

### Corner Radii Scale
- Photo: **4 px**
- Thumbnail & swatch details: **6 px**
- Standard controls & buttons: **8 px**
- Layer cards: **10 px**
- Floating panels & dialogs: **14 px**
- Empty-state drop area: **20 px**
- Fully rounded pills / toggles: **999 px**

### Shadows (Strict 0 Spread Rule)
- Standard floating panel: `0 4px 16px rgba(0, 0, 0, 0.16)`
- Brush bar, toast, first-run hint: `0 4px 16px rgba(0, 0, 0, 0.20)`
- Photo: `0 8px 24px rgba(0, 0, 0, 0.20)`
- Dialog & command palette: `0 24px 48px rgba(0, 0, 0, 0.28)`
- Standard focus glow: `0 0 8px rgba(255, 106, 61, 0.12)` + 1.5px coral outline
- **Rule**: Do not blur the background behind dialogs.

### Application Window Coordinates (1440 × 900 Target)
| Region | X | Y | Width | Height |
| :--- | :--- | :--- | :--- | :--- |
| **Title bar** | 8 | 8 | 1424 | 52 |
| **Photo metadata** | 64 | 98 | 1000 | 24 |
| **Photo canvas** | 64 | 134 | 1000 | 666 |
| **Collapsed left rail** | 8 | 370 | 40 | 184 |
| **Hero layer stack** | 1120 | 76 | 312 | 798 |
| **Bottom tool toolbar** | 364 | 836 | 400 | 48 |
| **Canvas status region**| 64 | 852 | 480 | 24 |
| **Performance status** | 824 | 852 | 240 | 24 |

*Note: The bottom toolbar is centered beneath the photo workspace, not the full window.*

---

## 5. Typography & Exact Wordmark Specification

### Named Text Styles
- **Body**: Inter 400, 13 / 20 px, 0 tracking
- **Label**: Inter 500, 13 / 20 px, 0 tracking
- **Section**: Inter 600, 10 / 16 px, **+1.3 tracking** (UPPERCASE for section headers, not field labels)
- **Title**: Inter 500, 20 / 28 px, 0 tracking
- **Display**: Inter 500, 32 / 40 px, 0 tracking
- **Numeric readouts**: Roboto Mono Regular 13 px (tabular)
- **Metadata**: 9–12 px with 20 px line height

### Final Wordmark (`circe`)
- Text: **`circe`** (lowercase, monochrome in `color/text`)
- Font: **Google Sans Flex ExtraBold** (Weight 800)
- Font-axis: Width **100**, Slant **0**, Roundness **0**, Grade **0**
- Application size: **20 px font size / 26 px line height**
- Letter spacing: **+0.1** (bounds: 51 × 26 px)
- Display specimen: **120 px / 156 px**, letter spacing **+0.6** (bounds: 292 × 156 px)
- **Rule**: Do NOT use negative tracking or intermediate +0.7/+4.2 spacing.
- **Font Delivery Plan**: Bundled as an **outlined vector SVG component** (`<CirceLogo />`, < 1.5 KB) to eliminate 200+ KB of proprietary variable font payload and ensure zero font load flash.

### Font Bundling Plan
- **Inter** (OFL 1.1): Bundled locally in `public/fonts/inter/` (Weights: 400, 500, 600; Latin & Latin-Ext; ~85 KB total `.woff2`).
- **Roboto Mono** (Apache 2.0): Bundled locally in `public/fonts/roboto-mono/` (Weight: 400; Latin; ~40 KB total `.woff2`).
- Total font weight budget: **< 130 KB** total, fully offline.

---

## 6. Shared Controls & Interaction Language

### Scrub Slider
- Standard row: **280 × 40**, radius **8**, horizontal padding **12**, gap **8**.
- Whole row is the scrub target; filled area sits behind the label.
- Value & unit sit at the right (Roboto Mono 13).
- **Double-click** to type numeric value; **hold Shift** for fine adjustment.
- **Feedback row** (280 × 18) appears immediately below active slider:
  `Default 20% · Δ +12 pts · ⇧ Fine`
- Default notch: 1 × 8 at X 56, Y 30.

### Other Shared Controls
- **Switch**: 32 × 20 track, 14 px thumb, 3 px padding.
- **Dropdown**: Label left; selected value and chevron `v` right.
- **Segmented control**: 280 × 40 outer; 4 px padding/gap; two 134 × 32 segments.
- **Color field**: 24 × 24 swatch (radius 6) with hex string and opacity percent.
- **Line-segment readout**: 280 × 88.
- **Image-picker**: 280 × 128 group with 280 × 100 drop tile.
- **States**: Default (`raised`), Hover (`control`), Active (coral fill), Focus (1.5 px coral outline + 8px soft glow at 12%), Disabled (35% opacity).

---

## 7. Component Mapping & Architectural Governance

| Circe Component | Existing Sentry Target File | Governance & Architecture Rules |
| :--- | :--- | :--- |
| **Curves Editor** | `src/effects/tone/CurvesSettings.tsx` | Specialized custom widget rendering 280 × 312 component with 280 × 200 curve graph, histogram, 4 handles (7px diameter), channel buttons (`RGB`, `R`, `G`, `B`), readouts (`In 136 / Out 154`), and toast integration. |
| **Unified Layer Card** | `src/ui/LayersPanel.tsx` & `src/ui/SettingsPanel.tsx` | **Governance Rules**:<br>1. Expand controls directly inside layer cards; do not create a separate inspector.<br>2. `src/ui/SettingsPanel.tsx` must remain **$\le 300$ lines**.<br>3. `NumericSliderControl` must remain in `SettingsPanel.tsx` (per `shortcutEnforcement.test.tsx` allowlist). |
| **Command Palette** | `src/ui/Sidebar.tsx` / `src/ui/AddEffectModal.tsx` | **Governance Rules**:<br>1. Shortcut registration (`⌘ K`) must strictly go through `shortcutManager` for conflict detection.<br>2. Preserves category badges (`sidebarBadges.test.tsx`). |
| **Bottom Tool Toolbar & Overlays** | `src/ui/TransformOverlay.tsx` | **Canvas Isolation Rule**: Bottom tool toolbar (400 × 48 at 364, 836) and transform overlays mount **strictly outside** `src/ui/Canvas.tsx`. Never touch canvas internals (`preserveDrawingBuffer`, double-RAF). |
| **2D Position Pad** | `src/ui/CoordinatePad2D.tsx` | 280 × 216 group with 180 × 180 pad (radius 10), 45px grid spacing, 32px crosshair arms, 10px handle, center button. |
| **Mask Painting UI** | `src/ui/LayerMaskSettings.tsx` & `src/ui/MaskThumbnail.tsx` | Brush bar (528 × 48 at 292, 154), overlay badge (178 × 32 at 84, 154), thumbnail (64 × 44), 7 actions: Add, Paint, Isolate, Invert, Enable, Apply, Delete. |
| **Title Bar** | `src/ui/TopBar.tsx` | 1424 × 52 floating title bar with logo, save status, undo/redo, zoom (84 × 32), compare (138 × 32), export (104 × 32). |
| **Floating Layout Persistence** | `src/ui/layoutPersistence.ts` | Panels now float insets (8px) rather than docked splitter percentages. Store panel folded states (`sentry_floating_layout_v1`) while preserving `Reset Layout` menu action. |

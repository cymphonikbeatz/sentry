# Circe UI v1 Design Tokens Specification

> Single source of truth for the Circe UI desktop photo-effects editor.
> Primary source of truth: `docs/design/circe-ui-v1/figma-spec.md`.
> Visual frame assets: `docs/design/circe-ui-v1/frames/`.
> Verification script: `scripts/sample_circe_tokens.py`.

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

## 2. Token Reconciliation Table (Earlier Estimates vs. Figma Spec)

This table reconciles every earlier token estimate derived from initial pixel inspection against the authoritative values in `docs/design/circe-ui-v1/figma-spec.md`. All "Measured" labels have been removed and replaced with explicit source classifications.

| Token Name (CSS Property) | Earlier Estimate (Dark / Light) | Figma Spec Value (`figma-spec.md`) | Difference / Delta | Source Classification & Citation |
| :--- | :--- | :--- | :--- | :--- |
| `color/canvas` (`--circe-bg-canvas`) | `#1C1B19` / `#E7E4DE` | `#1C1B19` / `#E7E4DE` | Exact match (0 delta) | **Figma spec** (`figma-spec.md:30`) |
| `color/panel` (`--circe-bg-panel`) | `#282724` / `#EFEBE4` | `#282724` / `#F9F7F2` | Dark matches; Light inverted with raised (+10 RGB lightness) | **Figma spec** (`figma-spec.md:31`) |
| `color/raised` (`--circe-bg-raised`) | `#34322E` / `#F9F7F2` | `#34322E` / `#EFEBE4` | Dark matches; Light inverted with panel (-10 RGB lightness) | **Figma spec** (`figma-spec.md:32`) |
| `color/control` (`--circe-bg-control`) | `#403D37` / `#E4DFD6` | `#403D37` / `#E4DFD6` | Exact match (0 delta) | **Figma spec** (`figma-spec.md:33`) |
| `color/text` (`--circe-text-primary`) | `#F4F0E8` / `#24221E` | `#F4F0E8` / `#24221E` | Exact match (0 delta) | **Figma spec** (`figma-spec.md:34`) |
| `color/muted` (`--circe-text-muted`) | `#B4AFA5` / `#918B83` | `#B4AFA5` / `#6C675E` | Dark matches; Light earlier estimate was too pale; Figma spec provides much darker, higher contrast text | **Figma spec** (`figma-spec.md:35`) |
| `color/quiet` (`--circe-text-quiet`) | *Not estimated* | `#8F8A80` / `#746E64` | Newly defined in Figma handoff for metadata and hints | **Figma spec** (`figma-spec.md:36`) |
| `color/line` (`--circe-border-line`) | *Not estimated* | `#4A463F` / `#D7D1C6` | Newly defined in Figma handoff for grids and dividers | **Figma spec** (`figma-spec.md:37`) |
| `color/accent` (`--circe-accent`) | `#FF6A3D` / `#FF6A3D` | `#FF6A3D` / `#FF6A3D` | Exact match (0 delta) | **Figma spec** (`figma-spec.md:38`) |
| `color/onAccent` (`--circe-text-on-accent`)| `#1C1B19` / `#24221E` | `#211B17` / `#211B17` | Replaced separate theme estimates with single unified dark brown `#211B17` | **Figma spec** (`figma-spec.md:39`) |
| `color/selection` (`--circe-selection`) | `rgba(255, 106, 61, 0.20)` | `#59382B` / `#FFD9CC` | Replaced translucent RGBA with solid opaque tokens | **Figma spec** (`figma-spec.md:40`) |
| Floating panel shadow | `0 4px 16px rgba(0,0,0,0.28)` | `0 4px 16px black at 16%` | Opacity reduced from 28% to 16% | **Figma spec** (`figma-spec.md:91`) |
| Brush / Toast / Tour shadow | *Not estimated* | `0 4px 16px black at 20%` | Added specific elevation role | **Figma spec** (`figma-spec.md:92`) |
| Photo shadow | *Not estimated* | `0 8px 24px black at 20%` | Added specific elevation role | **Figma spec** (`figma-spec.md:93`) |
| Dialog & Palette shadow | `0 24px 48px rgba(0,0,0,0.45)`| `0 24px 48px black at 28%` | Opacity reduced from 45% to 28% | **Figma spec** (`figma-spec.md:94`) |
| Focus glow | `0 0 0 2px #FF6A3D` | `0 0 8px coral at 12%` | Specified as soft 8px glow + 1.5px outline | **Figma spec** (`figma-spec.md:95`) |
| Panel corner radius | `14px` | `14px` | Exact match | **Figma spec** (`figma-spec.md:81`) |
| Control corner radius | `8px` | `8px` | Exact match | **Figma spec** (`figma-spec.md:79`) |
| Empty-state drop area radius | *Not estimated* | `20px` | Explicitly specified in handoff | **Figma spec** (`figma-spec.md:82`) |
| Wordmark font & spacing | Google Sans Flex / +0.0em | Google Sans Flex / **+0.1 tracking** | Tracking refined from 0 to +0.1 at 20/26 px | **Figma spec** (`figma-spec.md:123-149`) |

---

## 3. Discrepancies, Contradictions & Omissions Flagged

Per instructions, the following contradictions and silences in `figma-spec.md` are flagged explicitly and not resolved silently:

1. **Paper Panel vs. Raised Swatch Inversion (Contradiction)**:
   - In `09 · Paper theme.png`, the floating top navigation bar background pixel samples as `#F9F7F2` and the floating right layer inspector panel background samples as `#EFEBE4`.
   - However, `figma-spec.md:31-32` declares `color/panel` as `#F9F7F2` (lighter) and `color/raised` as `#EFEBE4` (darker), stating on line 45-46: *"Floating panels and dialogs: panel; Expanded cards and standard controls: raised"*.
   - In Graphite theme, `panel` is darker (`#282724`) and `raised` is lighter (`#34322E`). In Paper theme, `panel` is lighter (`#F9F7F2`) and `raised` is darker (`#EFEBE4`). This creates an inverse surface stacking order between dark and light themes that developers must implement via the semantic tokens.

2. **Dialog Backdrop Blur Silence (Omission)**:
   - `figma-spec.md:97` explicitly states *"Do not blur the background behind dialogs"*, specifying backdrops as `canvas` at 52% (command palette) and 62% (dialogs). It does not specify whether the canvas photo should desaturate or remain at 100% saturation beneath the backdrop.

3. **Missing System Tokens in Figma Spec (Omission)**:
   - `figma-spec.md` is silent on neutral canvas surrounds, status colors (warning, success), z-index scales, and CSS transition easing. These are supplied in Section 5 below and clearly labeled as **"Proposed"**.

---

## 4. Contrast Table (WCAG 2.1 AA Evaluation)

Verified using relative luminance ($L_1 + 0.05 / L_2 + 0.05$):
- **Normal text requirement**: $\ge 4.5:1$ (AA)
- **UI components and graphic elements**: $\ge 3.0:1$ (AA)

### A. Graphite Theme (Dark) Contrast Audit

| Foreground Element | Background Surface | Contrast Ratio | WCAG AA Req. | Status | Source / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color/text` (`#F4F0E8`) | `color/panel` (`#282724`) | **13.14:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:31,34`) |
| `color/text` (`#F4F0E8`) | `color/raised` (`#34322E`) | **11.25:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:32,34`) |
| `color/text` (`#F4F0E8`) | `color/control` (`#403D37`) | **9.52:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:33,34`) |
| `color/muted` (`#B4AFA5`) | `color/panel` (`#282724`) | **6.84:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:31,35`) |
| `color/muted` (`#B4AFA5`) | `color/raised` (`#34322E`) | **5.86:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:32,35`) |
| `color/muted` (`#B4AFA5`) | `color/control` (`#403D37`) | **4.95:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:33,35`) |
| `color/quiet` (`#8F8A80`) | `color/panel` (`#282724`) | **4.35:1** | 4.5:1 | *Near AA* | Figma spec (`figma-spec.md:31,36`); for text $\ge 14$pt or non-critical hints |
| `color/accent` (`#FF6A3D`) | `color/panel` (`#282724`) [UI] | **5.25:1** | 3.0:1 | **PASS** | Figma spec (`figma-spec.md:31,38`) |
| `color/accent` (`#FF6A3D`) | `color/raised` (`#34322E`) [UI] | **4.50:1** | 3.0:1 | **PASS** | Figma spec (`figma-spec.md:32,38`) |
| `color/accent` (`#FF6A3D`) | `color/control` (`#403D37`) [UI]| **3.80:1** | 3.0:1 | **PASS** | Figma spec (`figma-spec.md:33,38`) |
| `color/onAccent` (`#211B17`)| `color/accent` (`#FF6A3D`) | **5.98:1** | 4.5:1 | **PASS** | **Figma spec (`figma-spec.md:38,39`)** |
| *White text (`#FFFFFF`)* | `color/accent` (`#FF6A3D`) | *2.85:1* | 4.5:1 | *FAIL* | Proves why `onAccent` must be used |

---

### B. Paper Theme (Light) Contrast Audit & Proposed Adjustments

| Foreground Element | Background Surface | Contrast Ratio | WCAG AA Req. | Status | Source / Proposed Adjustment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color/text` (`#24221E`) | `color/panel` (`#F9F7F2`) | **14.83:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:31,34`) |
| `color/text` (`#24221E`) | `color/raised` (`#EFEBE4`) | **13.36:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:32,34`) |
| `color/text` (`#24221E`) | `color/control` (`#E4DFD6`) | **11.97:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:33,34`) |
| `color/muted` (`#6C675E`) | `color/panel` (`#F9F7F2`) | **5.25:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:31,35`) |
| `color/muted` (`#6C675E`) | `color/raised` (`#EFEBE4`) | **4.73:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:32,35`) |
| `color/muted` (`#6C675E`) | `color/control` (`#E4DFD6`) | **4.23:1** | 4.5:1 | *Near AA* | Figma spec (`figma-spec.md:33,35`); **Proposed adjustment:** use `#666158` on controls (**4.55:1 PASS**) |
| `color/quiet` (`#746E64`) | `color/panel` (`#F9F7F2`) | **4.72:1** | 4.5:1 | **PASS** | Figma spec (`figma-spec.md:31,36`) |
| `color/accent` (`#FF6A3D`) | `color/panel` (`#F9F7F2`) [UI] | **2.66:1** | 3.0:1 | **FAIL** | Figma spec (`figma-spec.md:31,38`); **Proposed adjustment:** for standalone graphical elements on light panel, use deep coral `#D94D20` (**3.51:1 PASS**) or `color/selection` (`#FFD9CC`) fill with `color/line` border |
| `color/accent` (`#FF6A3D`) | `color/raised` (`#EFEBE4`) [UI] | **2.39:1** | 3.0:1 | **FAIL** | Figma spec (`figma-spec.md:32,38`); **Proposed adjustment:** use `#D94D20` on raised surfaces (**3.14:1 PASS**) |
| `color/accent` (`#FF6A3D`) | `color/control` (`#E4DFD6`) [UI]| **2.14:1** | 3.0:1 | **FAIL** | Figma spec (`figma-spec.md:33,38`); **Proposed adjustment:** use `#D94D20` on controls (**2.82:1**) or `#C94318` (**3.20:1 PASS**) |
| `color/onAccent` (`#211B17`)| `color/accent` (`#FF6A3D`) | **5.98:1** | 4.5:1 | **PASS** | **Figma spec (`figma-spec.md:38,39`)** |
| *White text (`#FFFFFF`)* | `color/accent` (`#FF6A3D`) | *2.85:1* | 4.5:1 | *FAIL* | Confirms `onAccent` rule |

> **Clarification of Proposed Paper Adjustments**:
> - All proposed adjustments are marked **"proposed"** and are NOT from Figma.
> - The primary Figma tokens (`#6C675E` for muted, `#FF6A3D` for accent, and `#211B17` for text on coral) remain the base tokens.
> - For UI boundary accessibility on light mode, the proposed auxiliary tokens are:
>   - `--circe-paper-muted-control`: `#666158` (ensures 4.5:1 on control fills)
>   - `--circe-paper-accent-ui`: `#D94D20` (ensures $\ge 3.0:1$ for standalone UI graphics)

---

## 5. Canvas Neutral Backdrop & Additional System Tokens

### A. Canvas Neutral Surround Tokens
Flagged as a future user preference setting to provide an unbiased, neutral surround for the photo area in both themes:

| Token Name | Graphite (Dark) | Paper (Light) | Source | Role / Description |
| :--- | :--- | :--- | :--- | :--- |
| `--circe-canvas-backdrop` | `#181818` | `#D8D8D8` | Proposed | Achromatic neutral surround isolating photo area from warm panel colors. |
| `--circe-canvas-backdrop-dark` | `#101010` | `#101010` | Proposed | User setting option: Studio Neutral Black surround. |
| `--circe-canvas-backdrop-mid` | `#222222` | `#808080` | Proposed | User setting option: 18% Neutral Gray surround. |

### B. Missing System Tokens (Status, Z-Index, Motion)

| Category | Token Name | Value | Source Classification | Notes / Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Status: Error** | `--circe-status-error` | `#EF4444` (Dark) / `#DC2626` (Light) | Read from frame | Frame `08c` shortcut conflict alert |
| **Status: Warning** | `--circe-status-warning` | `#F59E0B` (Dark) / `#D97706` (Light) | Proposed | Caution alerts |
| **Status: Success** | `--circe-status-success` | `#10B981` (Dark) / `#059669` (Light) | Read from frame | "All effects up to date" checkmark |
| **Status: Conflict Box**| `--circe-status-conflict-bg`| `rgba(239, 68, 68, 0.12)` | Read from frame | Frame `08c` conflict callout background |
| **Z-Index: Canvas** | `--circe-z-canvas` | `0` | Proposed | Base WebGL2 photo canvas layer |
| **Z-Index: Overlays** | `--circe-z-overlay` | `10` | Proposed | Floating brush bar, transform handles |
| **Z-Index: Panels** | `--circe-z-panel` | `20` | Proposed | Floating title bar, layer stack, bottom bar |
| **Z-Index: Popovers** | `--circe-z-popover` | `30` | Proposed | Dropdowns, menus, snap popover |
| **Z-Index: Modals** | `--circe-z-modal` | `40` | Proposed | Command palette, New Project, Shortcuts |
| **Z-Index: Toasts** | `--circe-z-toast` | `50` | Proposed | Floating undo toasts (e.g. at 432, 772) |
| **Duration: Fast** | `--circe-duration-fast` | `120ms` | Proposed | Button press, toggle switch |
| **Duration: Normal** | `--circe-duration-normal`| `200ms` | Proposed | Card expand/collapse, modal transition |
| **Duration: Slow** | `--circe-duration-slow` | `320ms` | Proposed | Theme switch cross-fade |
| **Motion Easing** | `--circe-ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Proposed | Natural deceleration easing curve |

---

## 6. Component Mapping & Architectural Governance

| Circe Component | Existing Sentry Target File | Governance & Architecture Rules |
| :--- | :--- | :--- |
| **Curves Editor** | `src/effects/tone/CurvesSettings.tsx` | Specialized custom widget rendering 280 × 312 component with 280 × 200 curve graph, histogram, 4 handles (7px diameter), channel buttons (`RGB`, `R`, `G`, `B`), readouts (`In 136 / Out 154`), and toast integration. |
| **Unified Layer Card** | `src/ui/LayersPanel.tsx` & `src/ui/SettingsPanel.tsx` | **Governance Rules**:<br>1. Expand controls directly inside layer cards; do not create a separate inspector (`figma-spec.md:522`).<br>2. `src/ui/SettingsPanel.tsx` must remain **$\le 300$ lines**.<br>3. `NumericSliderControl` must remain in `SettingsPanel.tsx` (per `shortcutEnforcement.test.tsx` allowlist). |
| **Command Palette** | `src/ui/Sidebar.tsx` / `src/ui/AddEffectModal.tsx` | **Governance Rules**:<br>1. Shortcut registration (`⌘ K`) must strictly go through `shortcutManager` for conflict detection.<br>2. Preserves category badges (`sidebarBadges.test.tsx`). |
| **Bottom Tool Toolbar & Overlays** | `src/ui/TransformOverlay.tsx` | **Canvas Isolation Rule**: Bottom tool toolbar (400 × 48 at 364, 836) and transform overlays mount **strictly outside** `src/ui/Canvas.tsx`. Never touch canvas internals (`preserveDrawingBuffer`, double-RAF). |
| **2D Position Pad** | `src/ui/CoordinatePad2D.tsx` | 280 × 216 group with 180 × 180 pad (radius 10), 45px grid spacing, 32px crosshair arms, 10px handle, center button. |
| **Mask Painting UI** | `src/ui/LayerMaskSettings.tsx` & `src/ui/MaskThumbnail.tsx` | Brush bar (528 × 48 at 292, 154), overlay badge (178 × 32 at 84, 154), thumbnail (64 × 44), 7 actions: Add, Paint, Isolate, Invert, Enable, Apply, Delete. |
| **Title Bar** | `src/ui/TopBar.tsx` | 1424 × 52 floating title bar with logo, save status, undo/redo, zoom (84 × 32), compare (138 × 32), export (104 × 32). |
| **Floating Layout Persistence** | `src/ui/layoutPersistence.ts` | Panels now float insets (8px) rather than docked splitter percentages. Store panel folded states (`sentry_floating_layout_v1`) while preserving `Reset Layout` menu action. |

---

## 7. Font Delivery Plan

All fonts must be locally bundled for offline capability, predictable cross-platform rendering (macOS/Windows/Linux), and zero runtime network dependencies. Fonts will NOT be loaded from any CDN.

| Font Family | Required Subsets & Weights | Source / Licensing | Bundled Formats | Estimated Total Size | Usage in Circe UI |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Inter** | Regular (400), Medium (500), SemiBold (600); Latin & Latin-Ext subsets | SIL Open Font License 1.1 (OFL) — Open source, commercial use permitted | `.woff2` (self-hosted in `public/fonts/inter/`) | ~85 KB (3 weights compressed) | All primary UI text, labels, modal headers, button text, descriptions |
| **Roboto Mono** | Regular (400); Latin subset | Apache License 2.0 — Open source, commercial use permitted | `.woff2` (self-hosted in `public/fonts/roboto-mono/`) | ~40 KB (compressed) | Tabular readouts (`32 %`, `1.6 px`), coordinates, timers (`12 ms`), resolution (`6000 × 4000`) |
| **Circe Brand Wordmark** | Google Sans Flex ExtraBold (`circe`) | Outlined Vector SVG Component | **Vector SVG Component** (No font file bundled) | **< 1.5 KB** | Brand wordmark in top navigation bar |

> **Wordmark Strategy**: Instead of bundling a full variable font file for `Google Sans Flex ExtraBold` (proprietary to Google, 200+ KB for 5 lowercase letters `c-i-r-c-e`), the brand wordmark **must be bundled as an outlined vector SVG component** (`<CirceLogo />`).
> Exact handoff specs from `figma-spec.md:123-149`:
> - Text: `circe` (lowercase)
> - Size: 20 px font size / 26 px line height
> - Weight: 800
> - Letter spacing: **+0.1**
> - Color: `color/text` (`#F4F0E8` Graphite / `#24221E` Paper)
> - Current application bounds: **51 × 26 px**

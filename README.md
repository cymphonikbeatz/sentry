# Sentry

> Desktop photo & generative-art effects application built with **Tauri v2**, **WebGL2**, **React**, and **TypeScript**.

## Technology Stack
- **Shell**: Tauri v2
- **Core Engine**: WebGL2 hardware-accelerated pipeline with on-demand dirty-flag rendering
- **Frontend**: React 18, TypeScript (Strict Mode), Vanilla CSS
- **Design System**: Dark theme (`#0b1017` canvas, `#10161f` panels, `#ff8a4c` accent)

## Project Structure
```
src/
  gl/          # WebGL2 context, shader compilation, quad, framebuffer, capabilities
  layers/      # Layer stack data model & compositor stubs (Phase 2 engine)
  effects/     # Effect categories (tone, light, focus, texture, composite, etc.)
  ui/          # TopBar, Sidebar, Canvas, LayersPanel
src-tauri/     # Rust backend shell, native dialogs, binary file access
scripts/       # Build utilities and asset generators
```

## Note on Application Icons
> [!NOTE]
> The application icons in `src-tauri/icons/` are generated placeholder icons for development and packaging. They will be replaced with final brand iconography in a future release. The generation utility is located in `scripts/generate-icon.js`.

## Contributing & Agent Standing Rules
> [!IMPORTANT]
> All contributors and AI coding agents must read and strictly adhere to [docs/AGENT_RULES.md](docs/AGENT_RULES.md) before proposing or implementing changes.

## Development & Building

### Prerequisites
- Node.js (v20+ or v22 LTS)
- Rust (stable toolchain)
- Cargo

### Commands
```bash
# Install dependencies
npm install

# Start local dev server & desktop window
npm run tauri dev

# Run TypeScript strict type-checking
npx tsc --noEmit

# Run Rust linter (Clippy)
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings

# Build production binary & desktop installer
npm run tauri build
```

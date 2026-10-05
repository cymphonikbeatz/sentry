# SENTRY — STANDING RULES FOR THE AGENT

These apply to every task. If a task prompt conflicts with a rule, stop and ask.

## 1. WORKFLOW
- One task per branch, from an up-to-date main. Open a draft PR early.
- Never mix refactors with features in one commit. Refactors change no behavior.
- Squash-merge only after CI is green on all three jobs (Frontend Check, Native macOS, Native Windows). Tag `phase-N-complete` after merge.

## 2. THE GATE
- Before any push or any "done" report, run `npm run verify` and paste its full output. It must mirror `.github/workflows` exactly: same commands, same order, same tsconfig (test files included).
- "tsc clean" or "tests pass" alone is not evidence. If CI runs a step that verify does not, fix verify first.
- After pushing, confirm CI is green on the pushed commit before reporting.

## 3. EVIDENCE OVER ASSERTION
- Visual claims need before/after screenshots at stated settings.
- Performance claims need numbers: GPU timer-query, N runs, median and p95, same machine, same scene (Scene A/B).
- Correctness claims need a test or a numeric/pixel reference.
- Test images must come from `test-assets/` with a `LICENSES` file. No AI-generated photos, no unlicensed images.

## 4. COLOR RULES
- Composite in linear light. Anything that selects by brightness (glyph choice, threshold, dither, sort key) uses perceptual (sRGB-encoded) luminance unless the effect documents otherwise. Using linear luminance for selection was a real bug in Phase 5.
- Each effect declares its working color space in its registry entry.

## 5. RESOLUTION INDEPENDENCE
- Spatial parameters are in source-image pixels or normalized to image size, never screen pixels.
- The proxy preview and the full-resolution export must agree within a documented tolerance. Patterns (dither, grain, halftone, glyph grid) anchor to image pixel coordinates, not screen coordinates.

## 6. DETERMINISM
- Every random element takes a seed. No `Math.random` in render paths. Same seed + same image + same params = same output across macOS and Windows within tolerance.

## 7. PERFORMANCE
- The reference low-end machine is the Intel Mac with Iris Plus 655 graphics. Report ms per effect at 12 MP on it.
- Do not break the prefix cache. Reuse FBOs. No per-frame allocation. Warm shaders on startup or first use without blocking input.

## 8. EFFECT CONTRACT (every effect, every time)
- Registry entry with `paramSchema` (units and ranges declared), defaults, reset-to-defaults, documented color space.
- Works with masks, undo coalescing, presets, and per-layer visibility.
- Unit test for parameter handling, a GPU self-test or reference-image test for the shader, and an entry in the evidence report.

## 9. DO NOT TOUCH WITHOUT A SAFETY NET
- `preserveDrawingBuffer: true`, the double-RAF re-render, and the canvas unmount handling exist to fix a real bug (first image only appearing after Test Loss). Never change them without running the pixel-readback test and the Scene A/B benchmark before and after.

## 10. PLATFORMS
- macOS (Intel and Apple Silicon) and Windows. No hardcoded path separators, no case-sensitivity assumptions, no platform-only APIs without a fallback.

## 11. DEPENDENCIES AND LICENSING
- No new dependency without a license check and a one-line justification. No network calls from the app. Fonts and test assets need a recorded license.

## 12. REPORTING FORMAT (always)
- **Done / Not done / Not verified / Deviations from the prompt / Bugs found but not fixed / Risks.**
- Never drop a requirement silently. If the scope is too large, propose a split instead of shipping a partial.
- Never claim a visual result you did not screenshot.

## 13. KEYBOARD SHORTCUTS
- Every keyboard shortcut must be registered in shortcutManager (id, label, category, default binding) and consumed through shortcutManager.matches. No hardcoded key handlers. The enforcement test must pass.

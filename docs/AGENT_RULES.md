# SENTRY — STANDING RULES FOR THE AGENT

These apply to every task. If a task prompt conflicts with a rule, stop and ask.

## 1. WORKFLOW
- One task per branch, from an up-to-date main. Open a draft PR early.
- Never mix refactors with features in one commit. Refactors change no behavior.
- Never merge a PR and never create or move a tag unless explicitly told. Leave every PR open; the user merges after CI is green on all three jobs (Frontend Check & GPU Math (ubuntu-latest), Native Check (macos-latest), Native Check (windows-latest)). A PR that another branch is stacked on is merged with a merge commit, otherwise squash.
- Do not change CI workflow files or job names unless the task says so.

## 2. THE GATE
- Before any push or any "done" report, run `npm run verify 2>&1 | tee docs/evidence/<task>/verify.log` and commit the log. Link it in the report; never retype, trim, or summarize the output. It must mirror .github/workflows exactly: same commands, same order, same tsconfig (test files included).
- When you quote test counts, also commit `git ls-files | grep "__tests__/.*\.test\."` as test-files.txt. Counts must add up.
- "tsc clean" or "tests pass" alone is not evidence. If CI runs a step that verify does not, fix verify first.
- After pushing, confirm CI is green on the pushed commit before reporting.

## 3. EVIDENCE OVER ASSERTION
- Visual claims need before/after screenshots at stated settings.
- Performance claims need numbers: GPU timer-query, N runs, median and p95, same machine, same scene (Scene A/B).
- Correctness claims need a test or a numeric/pixel reference.
- Every check must be shown failing on a deliberately broken input and passing on a good one. Baselines come from an independent source or are confirmed by eye, and tolerances are never widened to make a check pass.
- Benchmarks use the calibrated harness (trivial and heavy calibration rows included), never performance.now alone.
- Test images must come from test-assets/ with a LICENSES file. No AI-generated photos, no unlicensed images.

## 4. COLOR RULES
- Composite in linear light. Anything that selects by brightness (glyph choice, threshold, dither, sort key) uses perceptual (sRGB-encoded) luminance unless the effect documents otherwise. Using linear luminance for selection was a real bug in Phase 5.
- Each effect declares its working color space in its registry entry.

## 5. RESOLUTION INDEPENDENCE
- Spatial parameters are in source-image pixels or normalized to image size, never screen pixels.
- The proxy preview and the full-resolution export must agree within a documented tolerance. Patterns (dither, grain, halftone, glyph grid) anchor to image pixel coordinates, not screen coordinates.

## 6. DETERMINISM
- Every random element takes a seed. No Math.random in render paths. Same seed + same image + same params = same output across macOS and Windows within tolerance.

## 7. PERFORMANCE
- The reference low-end machine is the Intel Mac with Iris Plus 655 graphics. Measure with GPU timer queries (EXT_disjoint_timer_query_webgl2), bust the prefix cache every iteration, 30+ runs, median and p95. Include calibration passes (trivial and heavy) so the harness can be trusted.
- A trivial full-resolution RGBA16F pass costs about 12 ms at 12 MP on this GPU (memory-bound), so budgets are relative. Report each effect at 12 MP and at a 2 MP viewport size, with its ratio to the trivial-pass baseline. Flag any effect above 3x the baseline at 12 MP or above 4 ms at 2 MP.
- Do not break the prefix cache. Reuse FBOs. No per-frame allocation. Warm shaders on startup or first use without blocking input.

## 8. EFFECT CONTRACT (every effect, every time)
- Registry entry with paramSchema (units and ranges declared), defaults, reset-to-defaults, documented color space.
- Works with masks, undo coalescing, presets, and per-layer visibility.
- Unit test for parameter handling, a GPU self-test golden case for the shader (fixed input and seed, golden output, tolerance; a Vitest-only test does not count), and an entry in the evidence report.
- The effect's settings UI comes from paramSchema (custom widget only where truly needed), and the effect is documented in docs/ADDING_AN_EFFECT.md terms.

## 9. DO NOT TOUCH WITHOUT A SAFETY NET
- preserveDrawingBuffer:true, the double-RAF re-render, and the canvas unmount handling exist to fix a real bug (first image only appearing after Test Loss). Never change them without running the first-image-load pixel-readback check (it must read after the frame is presented and fail on pixel content) and the Scene A/B benchmark before and after.

## 10. PLATFORMS
- macOS (Intel and Apple Silicon) and Windows. No hardcoded path separators, no case-sensitivity assumptions, no platform-only APIs without a fallback.

## 11. DEPENDENCIES AND LICENSING
- No new dependency without a license check and a one-line justification. No network calls from the app. Fonts and test assets need a recorded license.

## 12. REPORTING FORMAT (always)
- Done / Not done / Not verified / Deviations from the prompt / Bugs found but not fixed / Risks.
- Never drop a requirement silently. If the scope is too large, propose a split instead of shipping a partial.
- Never claim a visual result you did not screenshot.
- "Not verified" lists things relevant to this task (not boilerplate such as installers you did not touch). Never change an earlier report's statuses without saying so.

## 13. KEYBOARD SHORTCUTS
- Every keyboard shortcut must be registered in shortcutManager (id, label, category, default binding) and consumed through shortcutManager.matches. No hardcoded key handlers. Match symbol keys by physical code where needed. The enforcement test must pass. Menu items show live bindings.

## 14. UI REFACTORS
- Any change that must not alter the UI is proven by committed before/after screenshots plus a computed-style diff (scripts/capture_ui_baseline.mjs, scripts/verify_css_advanced.mjs, scripts/verify_ruleset.mjs), including hover/focus/active and dynamic-class states. New UI states you add go into the baseline.
- **Visual Regression Pass Criteria**:
  - The baseline reference is recorded in `docs/evidence/settings-panel/baseline/` with empirical noise bounds in `docs/evidence/baseline-noise.json`.
  - For future PRs comparing `--after` against baseline: every state must be **byte-identical** to the baseline reference PNG, unless the state is explicitly listed in `docs/evidence/baseline-noise.json`.
  - For states in the recorded noise set (e.g. backdrop blur, SVG curve antialiasing, GPU rasterizer 1-LSB jitter), differences are accepted **only if** their `maxDelta` and `diffPixels` stay strictly within or equal to the recorded noise range. Any state not in the noise set that differs, or any difference exceeding the recorded noise floor, is an immediate regression failure.

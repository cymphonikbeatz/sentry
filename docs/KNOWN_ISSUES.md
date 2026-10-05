# Sentry Known Issues & Technical Debt

This document tracks known performance characteristics, hardware edge cases, and deferred architectural optimizations to be addressed in subsequent phases.

---

### 1. Pointillism First-Frame Shader Compilation Latency (Phase 6 $\to$ Phase 10)

- **Issue**: The Pointillism effect exhibits a high first-frame "cold start" latency of approximately **632 ms** on the reference low-end Intel Iris Plus Graphics 655 test environment.
- **Cause**: The Pointillism fragment shader executes complex procedural Worley/Voronoi jitter hashing, multi-cell neighborhood distance calculations, and dynamic dot scale modulation in a single shader program. When first invoked, the browser WebGL implementation and driver (ANGLE Metal on macOS) must JIT-compile and link the shader and build the Metal pipeline state object (PSO) synchronously on the main rendering thread.
- **Steady-State Performance**: Pure GPU steady-state execution time is **~10.5–14 ms** at 12.0 MP (4000×3000 RGBA16F), which is within normal interactive bounds.
- **Resolution Plan (Phase 10 - Performance & Polish)**:
  - Implement asynchronous background shader pre-warming and program linking during application startup or idle cycles using `KHR_parallel_shader_compile` (or the WebGL2 parallel compile extension).
  - Pre-bind and warm all registered effect shaders before user selection so that no JIT compilation occurs on the interactive animation path.

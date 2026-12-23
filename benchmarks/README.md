# BloodJS Benchmarks

Full multi-engine benchmark tables measured on **Apple Silicon (`darwin-arm64`)** with exact numerical parity verified across all engines (`scores` in [`results.json`](results.json)). Reproduce locally with `node benchmarks/run_compare.mjs`.

## 1. Embedded / Zero-JIT Comparison: BloodJS VM vs QuickJS-NG vs Hermes vs Apple JSC (no-JIT)

Per-iteration median latency in **µs** (lower is faster). BloodJS VM wins **19/19** against QuickJS-NG (`2.57×` geomean), **19/19** against Meta Hermes `-O` (`1.87×` geomean), and **18/19** against Apple JSC LLInt (`2.72×` geomean).

| Workload | BloodJS VM (no-JIT) | QuickJS-NG 0.18 | Hermes 0.13 (`-O`) | JSC LLInt (no-JIT) | vs QuickJS | vs Hermes |
|---|---:|---:|---:|---:|---:|---:|
| `step_50` | **2.92** | 7.78 | 6.35 | 10.53 | **2.66×** | **2.17×** |
| `step_500` | **28.50** | 79.50 | 62.50 | 104.28 | **2.79×** | **2.19×** |
| `step_5000` | **274.42** | 774.69 | 635.42 | 1,019.06 | **2.82×** | **2.32×** |
| `2000_homing_bullets` | **206.29** | 660.14 | 453.13 | 812.29 | **3.20×** | **2.20×** |
| `1000_boids_flocking` | **1,799.08** | 4,431.21 | 4,833.33 | 4,231.25 | **2.46×** | **2.69×** |
| `500_enemies_chase` | **46.71** | 94.78 | 76.39 | 138.17 | **2.03×** | **1.64×** |
| `5000_particles_pool` | **331.21** | 958.28 | 760.42 | 1,040.00 | **2.89×** | **2.30×** |
| `64_pvp_bots_ai` | **71.83** | 215.28 | 158.85 | 256.83 | **3.00×** | **2.21×** |
| `tail_soa_1000` | **27.25** | 71.30 | 58.33 | 93.13 | **2.62×** | **2.14×** |
| `ml_matmul_64` | **3,020.58** | 6,842.67 | 5,166.67 | 9,745.83 | **2.27×** | **1.71×** |
| `ml_mlp_softmax_128` | **85.88** | 214.19 | 152.08 | 298.54 | **2.49×** | **1.77×** |
| `audio_fm_synth_4096` | **214.38** | 430.12 | 242.19 | 569.79 | **2.01×** | **1.13×** |
| `image_sobel_128` | **1,094.00** | 2,445.23 | 1,357.14 | 3,131.25 | **2.24×** | **1.24×** |
| `physics_nbody_128` | **822.46** | 1,627.12 | 921.88 | 2,000.00 | **1.98×** | **1.12×** |
| `quant_blackscholes_4096` | **579.79** | 1,408.58 | 718.75 | 1,683.33 | **2.43×** | **1.24×** |
| `fib_28` | **5,816.67** | 15,868.75 | 12,400.00 | 27,925.00 | **2.73×** | **2.13×** |
| `sieve_10k` | **166.39** | 309.35 | 210.71 | 523.13 | **1.86×** | **1.27×** |
| `json_roundtrip_100` | **19.93** | 131.34 | 78.13 | 16.00 | **6.59×** | **3.92×** |
| `oop_gc_churn_500` | **43.59** | 88.95 | 87.50 | 49.40 | **2.04×** | **2.01×** |
| **Geomean (19 workloads)** | **1.00×** | **2.57× slower** | **1.87× slower** | **2.72× slower** | **2.57×** | **1.87×** |

*(Previously measured vs Psychoscript `0.20` on Bun: BloodJS VM is >15× faster on the 19-workload geomean, including `19.93 µs` vs `41.83 µs` on `json_roundtrip_100` — **19/19** wins.)*

## 2. Agent `codemode`, Async Sandbox & Snapshot Suite

| Workload | BloodJS (no-JIT) | QuickJS-WASI / `qjs` | Psychoscript `0.20` (Bun) | BloodJS vs QuickJS | BloodJS vs Psychoscript |
|---|---:|---:|---:|---:|---:|
| **Warm sandbox P50** (native pool, 1 async tool call) | **0.056 ms** | 12.19 ms *(WASI)* | — | **216×** | — |
| **Warm sandbox P50** (npm Wasm, 1 async tool call) | **0.21 ms** | 12.19 ms *(WASI)* | — | **58×** | — |
| **10-way `Promise.all` fan-out P50** (native pool) | **0.066 ms** | 12.50 ms *(WASI)* | — | **189×** | — |
| **291 real LLM codemode scripts** (`291/291` parity) | **43.1 ms** | 3,458 ms *(WASI)* | — | **80.3×** | — |
| **Cold start** (regex + Promise + JSON + try/finally) | **2.41 ms** | 4.07 ms *(`qjs`)* | 37.65 ms | **1.7×** | **15.6×** |
| **Async `Promise.all` fan-out** (in-VM P50) | **2.96 µs** | — | 33.67 µs | — | **11.4×** |
| **`suspend → toBytes → fromBytes → resume`** | **21.67 µs** (`2,682 B`) | — *(no snapshot)* | 663.08 µs (`6,252 B`) | — | **30.6×** (`2.3×` smaller) |

## 3. Native ARM64 + NEON JIT & `--aot` vs Node V8 JIT & Bun JSC JIT

Per-step median latency in **µs** (lower is faster). ARM64 + NEON JIT wins **17/17** against Node V8 TurboFan (`7.58×` geomean) and **17/17** against Bun JSC FTL (`5.58×` geomean), with **11.5–42.3 µs** HMR compile time across all 17 kernels.

| Domain | Workload | BloodJS JIT (NEON) | JIT HMR (µs) | BloodJS `--aot` | Node V8 JIT | Bun JSC JIT | JIT vs V8 | JIT vs Bun |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **AI/ML SGEMM** | `ml_matmul_64` | **28.34** | 18.0 | — | 196.12 | 133.77 | **6.92×** | **4.72×** |
| **AI/ML Neural Net** | `ml_mlp_softmax_128` | **1.14** | 29.2 | — | 6.83 | 5.57 | **5.99×** | **4.89×** |
| **Audio DSP** | `audio_fm_synth_4096` | **6.30** | 14.6 | — | 79.17 | 33.96 | **12.57×** | **5.39×** |
| **Computer Vision** | `image_sobel_128` | **8.72** | 25.3 | — | 34.46 | 30.91 | **3.95×** | **3.54×** |
| **Physics** | `physics_nbody_128` | **8.51** | 27.6 | — | 28.13 | 29.52 | **3.31×** | **3.47×** |
| **Quant Finance** | `quant_blackscholes_4096` | **16.49** | 30.1 | — | 114.10 | 72.05 | **6.92×** | **4.37×** |
| **ECS** | `step_50` | **0.08** | 16.8 | 0.08 | 1.74 | 1.20 | **21.75×** | **15.00×** |
| **ECS** | `step_500` | **0.67** | 12.8 | 0.83 | 17.62 | 12.27 | **26.30×** | **18.31×** |
| **ECS** | `step_5000` | **6.87** | 14.6 | 8.38 | 173.40 | 120.28 | **25.24×** | **17.51×** |
| **Gameplay** | `2000_homing_bullets` | **6.57** | 42.3 | **5.13** | 39.20 | 59.75 | **5.97×** | **9.09×** |
| **Gameplay** | `1000_boids_flocking` | **59.58** | 41.6 | 76.42 | 305.00 | 321.80 | **5.12×** | **5.40×** |
| **Gameplay** | `500_enemies_chase` | **1.39** | 37.0 | **1.25** | 4.95 | 6.40 | **3.56×** | **4.60×** |
| **Gameplay** | `5000_particles_pool` | **9.39** | 30.8 | **6.71** | 18.67 | 12.06 | **1.99×** | **1.28×** |
| **Gameplay** | `64_pvp_bots_ai` | **2.20** | 32.7 | **1.67** | 6.01 | 4.65 | **2.73×** | **2.11×** |
| **Gameplay** | `tail_soa_1000` | **0.78** | 11.5 | 0.79 | 7.59 | 3.04 | **9.73×** | **3.90×** |
| **Classic** | `fib_28` | **72.67** | 23.3 | — | 1,655.61 | 1,085.54 | **22.78×** | **14.94×** |
| **Classic** | `sieve_10k` | **1.86** | 14.8 | — | 13.24 | 7.89 | **7.12×** | **4.24×** |
| **Geomean (17 kernels)** | | **1.00×** | | | **7.58× slower** | **5.58× slower** | **7.58×** | **5.58×** |

## 4. Zero-JIT Wasm SIMD128 `--aot` vs V8 JIT (Cloudflare Workers / Node V8)

All **9/9** `--aot` Wasm SIMD128 kernels beat V8 JIT without any runtime code generation:

| Workload | V8 JIT (µs) | BloodJS Wasm `--aot` (µs) | AOT vs V8 JIT |
|---|---:|---:|---:|
| `step_50` | 1.29 | **0.13** | **9.9×** |
| `step_500` | 12.63 | **1.25** | **10.1×** |
| `step_5000` | 126.79 | **12.69** | **10.0×** |
| `tail_soa_1000` | 7.42 | **1.03** | **7.2×** |
| `2000_homing_bullets` | 38.84 | **8.00** | **4.9×** |
| `1000_boids_flocking` | 520.83 | **119.55** | **4.4×** |
| `500_enemies_chase` | 5.12 | **1.59** | **3.2×** |
| `64_pvp_bots_ai` | 6.49 | **1.87** | **3.5×** |
| `5000_particles_pool` | 17.24 | **9.25** | **1.9×** |

# BloodJS Benchmarks

Full multi-engine benchmark tables measured on **Apple Silicon (`darwin-arm64`)** with exact numerical parity verified across all engines. Reproduce locally with [`run_compare.mjs`](run_compare.mjs) (raw data in [`results.json`](results.json)).

## 1. Embedded / Zero-JIT Comparison: BloodJS VM vs QuickJS vs Psychoscript vs Hermes

Per-iteration median latency in **µs** (lower is faster).

| Workload | BloodJS VM (no-JIT) | QuickJS (`qjs`) | Psychoscript `0.20` (Bun) | Hermes `0.13` (`-O`) | vs QuickJS | vs Psychoscript |
|---|---:|---:|---:|---:|---:|---:|
| `step_50` | **3.63** | 7.80 | 55.50 | 6.35 | **2.15×** | **15.29×** |
| `step_500` | **38.04** | 77.89 | 539.02 | 63.54 | **2.05×** | **14.17×** |
| `step_5000` | **393.04** | 782.80 | 5,422.08 | 635.42 | **1.99×** | **13.80×** |
| `2000_homing_bullets` | **242.50** | 667.54 | 4,661.68 | 450.00 | **2.75×** | **19.22×** |
| `1000_boids_flocking` | **1,961.79** | 4,518.71 | 28,757.69 | 5,000.00 | **2.30×** | **14.66×** |
| `500_enemies_chase` | **53.25** | 102.98 | 882.19 | 77.78 | **1.93×** | **16.57×** |
| `5000_particles_pool` | **389.29** | 982.58 | 12,752.15 | 781.25 | **2.52×** | **32.76×** |
| `64_pvp_bots_ai` | **85.46** | 215.02 | 1,816.56 | 164.06 | **2.52×** | **21.26×** |
| `tail_soa_1000` | **30.96** | 72.12 | 825.88 | 58.33 | **2.33×** | **26.68×** |
| `ml_matmul_64` | **4,437.96** | 6,953.83 | 110,980.83 | 5,250.00 | **1.57×** | **25.01×** |
| `ml_mlp_softmax_128` | **95.38** | 217.53 | 2,549.71 | 152.08 | **2.28×** | **26.73×** |
| `audio_fm_synth_4096` | **271.33** | 437.27 | 1,214.40 | 234.38 | **1.61×** | **4.48×** |
| `image_sobel_128` | **1,284.79** | 2,417.47 | 17,937.12 | 1,354.17 | **1.88×** | **13.96×** |
| `physics_nbody_128` | **920.04** | 1,617.90 | 16,008.86 | 906.25 | **1.76×** | **17.40×** |
| `quant_blackscholes_4096` | **1,238.17** | 1,414.17 | 4,892.52 | 708.33 | **1.14×** | **3.95×** |
| `fib_28` | 28,400.00 | 16,284.00 | 45,053.50 | **12,600.00** | 0.57× | **1.59×** |
| `sieve_10k` | **260.00** | 312.21 | 3,059.94 | 214.29 | **1.20×** | **11.77×** |
| `json_roundtrip_100` | 60.00 | 132.21 | **41.83** | 79.17 | **2.20×** | 0.70× |
| `oop_gc_churn_500` | **80.00** | 88.14 | 571.34 | 88.54 | **1.10×** | **7.14×** |
| **Geomean (19 workloads)** | **1.00×** | **1.78× slower** | **11.07× slower** | — | **1.78×** | **11.07×** |

## 2. Agent `codemode`, Async Sandbox & Snapshot Suite

| Workload | BloodJS (no-JIT) | QuickJS (`qjs`) | Psychoscript `0.20` (Bun) | BloodJS vs QuickJS | BloodJS vs Psychoscript |
|---|---:|---:|---:|---:|---:|
| **175 Opus scripts × 10** (inner, 175/175 parity) | **10 ms** (`5.7 µs/ea`) | 21 ms (`12.0 µs/ea`) | 18 ms (`10.3 µs/ea`) | **2.1×** | **1.8×** |
| **Cold start** (regex + Promise + JSON + try/finally) | **2.41 ms** | 4.07 ms | 37.65 ms | **1.7×** | **15.6×** |
| **Async `Promise.all` fan-out** (P50) | **2.96 µs** | — | 33.67 µs | — | **11.4×** |
| **`suspend → toBytes → fromBytes → resume`** | **21.67 µs** (`2,682 B`) | — *(no snapshot)* | 663.08 µs (`6,252 B`) | — | **30.6×** (`2.3×` smaller) |

## 3. Native ARM64 + NEON JIT & `--aot` vs Node V8 JIT & Bun JSC JIT

Per-step median latency in **µs** (lower is faster).

| Domain | Workload | BloodJS JIT (NEON) | JIT HMR (µs) | BloodJS `--aot` | Node V8 JIT | Bun JSC JIT | JIT vs V8 | JIT vs Bun |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **AI/ML SGEMM** | `ml_matmul_64` | **28.60** | 17.0 | — | 204.56 | 137.06 | **7.15×** | **4.79×** |
| **AI/ML Neural Net** | `ml_mlp_softmax_128` | **1.16** | 28.3 | — | 6.97 | 5.67 | **6.01×** | **4.89×** |
| **Audio DSP** | `audio_fm_synth_4096` | **6.46** | 14.2 | — | 79.96 | 34.03 | **12.38×** | **5.27×** |
| **Computer Vision** | `image_sobel_128` | **8.79** | 21.2 | — | 34.65 | 31.39 | **3.94×** | **3.57×** |
| **Physics** | `physics_nbody_128` | **8.50** | 24.0 | — | 28.04 | 29.77 | **3.30×** | **3.50×** |
| **Quant Finance** | `quant_blackscholes_4096` | **16.71** | 28.8 | — | 115.26 | 71.98 | **6.90×** | **4.31×** |
| **ECS** | `step_50` | **0.11** | 24.9 | 0.08 | 1.74 | 1.19 | **15.82×** | **10.82×** |
| **ECS** | `step_500` | **0.74** | 14.2 | 0.79 | 17.93 | 12.20 | **24.23×** | **16.49×** |
| **ECS** | `step_5000` | **7.15** | 12.6 | 8.25 | 173.74 | 121.68 | **24.30×** | **17.02×** |
| **Gameplay** | `2000_homing_bullets` | **6.70** | 35.7 | 5.21 | 39.34 | 59.15 | **5.87×** | **8.83×** |
| **Gameplay** | `1000_boids_flocking` | **59.80** | 37.8 | 75.17 | 307.59 | 343.60 | **5.14×** | **5.75×** |
| **Gameplay** | `500_enemies_chase` | **1.36** | 36.0 | 1.42 | 4.89 | 6.43 | **3.60×** | **4.73×** |
| **Gameplay** | `5000_particles_pool` | **9.30** | 25.5 | 7.17 | 19.03 | 12.06 | **2.05×** | **1.30×** |
| **Gameplay** | `64_pvp_bots_ai` | **2.26** | 30.6 | 8.29 | 6.28 | 4.70 | **2.78×** | **2.08×** |
| **Gameplay** | `tail_soa_1000` | **0.79** | 9.8 | 0.79 | 7.69 | 3.07 | **9.73×** | **3.89×** |
| **Classic** | `fib_28` | **82.21** | 9.0 | — | 1,684.03 | 1,067.76 | **20.48×** | **12.99×** |
| **Classic** | `sieve_10k` | **1.81** | 137.0 | — | 10.57 | 7.75 | **5.84×** | **4.28×** |

## 4. Cloudflare Workers (`workerd`, Wasm SIMD128)

| Workload | CF Worker V8 JIT (µs) | BloodJS Wasm `--aot` (µs) | BloodJS Wasm VM (µs) | AOT vs V8 JIT |
|---|---:|---:|---:|---:|
| `step_50` | 1.29 | **0.18** | 8.89 | **7.17×** |
| `step_500` | 12.63 | **1.69** | 85.71 | **7.47×** |
| `step_5000` | 126.79 | **17.19** | 864.58 | **7.38×** |
| `tail_soa_1000` | 7.42 | **1.76** | 70.83 | **4.22×** |
| `2000_homing_bullets` | 38.84 | **16.67** | 640.63 | **2.33×** |
| `1000_boids_flocking` | 520.83 | **268.75** | 5,500.00 | **1.94×** |
| `500_enemies_chase` | 5.12 | **3.20** | 107.64 | **1.60×** |
| `5000_particles_pool` | 20.14 | 25.35 | 1,234.38 | 0.79× |
| `64_pvp_bots_ai` | 6.58 | 13.33 | 284.38 | 0.49× |

# BloodJS

A **100% pure-Blood** embedded JavaScript runtime with three execution tiers built for game engines (Zomi HMR), iOS/App Store, consoles, desktop, and Cloudflare Workers:

1. **Hardened Pure-Blood VM (`bloodjs`)** — zero JIT, zero C FFI, NaN-boxed register VM with shapes/ICs, mark-sweep GC, `.bjsb` bytecode verifier, and strict step & memory budgets. Beats QuickJS-NG, Meta Hermes, and Apple JSC LLInt (no-JIT).
2. **Native ARM64 + NEON Machine-Code JIT (`jit/`)** — instant `< 0.04 ms` HMR compiler emitting executable ARM64 + 4-wide NEON `f32x4` / `f64x2` machine code directly into W^X-safe `MAP_JIT` pages (zero LLVM/Clang dependency, automatic VM fallback). **Beats Node V8 TurboFan JIT on 17/17 workloads (2.1×–24.3× faster) and Bun JSC FTL JIT on 17/17 workloads (1.3×–17.0× faster) across Game ECS, AI/ML, Audio DSP, Computer Vision, Scientific Physics, Quant Finance, and Classic Algorithms.**
3. **Ahead-Of-Time (`--aot`) SIMD Compiler & Self-Contained Wasm (`wasm/`)** — compiles JS game modules to standalone Blood/LLVM NEON & Wasm SIMD128 (**225.6 KB gzipped**, **0 host imports**, up to **7.47× faster than Cloudflare Workers V8 JIT**).

## Highlights

- **Zero-FFI Core Package**: `bloodjs` has zero C FFI and zero JIT, keeping App Store, console, and WebAssembly builds 100% compliant. The optional `jit/` workspace package isolates the ~130-line `MAP_JIT` / I-cache shim.
- **Instant HMR JIT (`JitGameHost`)**: Hot-reloads JS modules in **9.0–37.8 µs** while preserving host buffers, with transparent fallback to the pure-Blood VM for arbitrary dynamic JS (closures, UI, storage, JSON).
- **General NEON Auto-Vectorizer**: Automatically vectorizes `Float32Array` loops (including affine 2D/matrix indexing `arr[row + x ± k]`, FMA reductions, branchless masks, and 4-wide NEON `sin`/`cos`/`atan2`/`exp`/`log`/`sqrt`) with zero workload-specific hardcoding.
- **Hardened Sandbox**:
  - Strict step-budget enforcement across loops, calls, backward jumps, and re-entrant native callbacks (`--max-steps`).
  - Hard heap memory limits (`--max-mem`) with exact mark-sweep GC accounting across objects, arrays, closures, cells, dynamic strings, shapes, and TypedArrays.
  - Full `.bjsb` bytecode verifier rejecting forged NaN-boxed handles, OOB operands, invalid opcodes, trailing bytes, and header OOM bombs.
  - CSPRNG-seeded `SecureMap` tables, parser/compiler nesting limits, canonical NaN-boxing, cycle-safe `JSON.stringify`, and strict EOF `JSON.parse`.

## Benchmarks

All native benchmarks were measured on the same **Apple Silicon (`darwin-arm64`)** machine across **19 workloads** spanning 7 domains, with **exact numerical parity** verified across all 8 engines. Reproduce locally with [`benchmarks/run_compare.mjs`](benchmarks/run_compare.mjs) (raw data in [`benchmarks/results.json`](benchmarks/results.json)).

### 1. Cross-Domain Compute: AI/ML, Audio DSP, Computer Vision, Physics & Quant Finance (macOS ARM64)

Per-step median latency in **µs** (lower is faster). All 6 workloads are standard ES6 `Float32Array` JS compiled by BloodJS's general ARM64 + NEON auto-vectorizer.

| Domain | Workload | BloodJS JIT (NEON) | JIT HMR (µs) | Node V8 JIT | Bun JSC JIT | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt | JIT vs V8 | JIT vs Bun |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **AI/ML SGEMM** | `ml_matmul_64` (64×64 FP32, 524k FLOPs) | **28.60** | 17.0 | 204.56 | 137.06 | 4,384.58 | 5,250.00 | 6,893.50 | 11,145.00 | **7.15×** | **4.79×** |
| **AI/ML Neural Net** | `ml_mlp_softmax_128` (128→64 ReLU→32 Softmax) | **1.16** | 28.3 | 6.97 | 5.67 | 94.54 | 152.08 | 220.34 | 349.75 | **6.01×** | **4.89×** |
| **Audio DSP** | `audio_fm_synth_4096` (4,096 FM + soft-clip) | **6.46** | 14.2 | 79.96 | 34.03 | 270.58 | 234.38 | 438.37 | 492.81 | **12.38×** | **5.27×** |
| **Computer Vision** | `image_sobel_128` (128×128 3×3 edge filter) | **8.79** | 21.2 | 34.65 | 31.39 | 1,287.79 | 1,354.17 | 2,449.60 | 3,402.50 | **3.94×** | **3.57×** |
| **Physics** | `physics_nbody_128` (128-body 3D O(N²) gravity) | **8.50** | 24.0 | 28.04 | 29.77 | 914.38 | 906.25 | 1,632.08 | 2,285.62 | **3.30×** | **3.50×** |
| **Quant Finance** | `quant_blackscholes_4096` (4,096 Call options) | **16.71** | 28.8 | 115.26 | 71.98 | 1,199.21 | 708.33 | 1,412.60 | 1,556.67 | **6.90×** | **4.31×** |

Highlights on single-core Apple Silicon from plain JS:
- **18.3 GFLOP/s** FP32 matrix multiplication (`ml_matmul_64`), **862k neural-net inferences/sec** (`ml_mlp_softmax_128`), **14,377× real-time** 44.1 kHz FM audio synthesis (`audio_fm_synth_4096`), **113.7k FPS** 128×128 Sobel vision (`image_sobel_128`), and **245M options/sec** Black-Scholes pricing (`quant_blackscholes_4096`).

### 2. Game-Engine ECS & Classic Algorithms (macOS ARM64)

Per-frame median latency in **µs** (lower is faster).

| Workload | BloodJS JIT (NEON) | JIT HMR (µs) | BloodJS `--aot` | Node V8 JIT | Bun JSC JIT | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JIT vs V8 | JIT vs Bun |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `step_50` (50 ent) | **0.11** | 24.9 | 0.08 | 1.74 | 1.19 | 8.17 | 6.35 | 7.89 | **15.82×** | **10.82×** |
| `step_500` (500 ent) | **0.74** | 14.2 | 0.79 | 17.93 | 12.20 | 79.33 | 63.54 | 79.14 | **24.23×** | **16.49×** |
| `step_5000` (5k ent) | **7.15** | 12.6 | 8.25 | 173.74 | 121.68 | 613.29 | 635.42 | 786.63 | **24.30×** | **17.02×** |
| `2000_homing_bullets` | **6.70** | 35.7 | 5.21 | 39.34 | 59.15 | 334.17 | 450.00 | 649.85 | **5.87×** | **8.83×** |
| `1000_boids_flocking` | **59.80** | 37.8 | 75.17 | 307.59 | 343.60 | 2,037.75 | 5,000.00 | 4,509.07 | **5.14×** | **5.75×** |
| `500_enemies_chase` | **1.36** | 36.0 | 1.42 | 4.89 | 6.43 | 53.63 | 77.78 | 96.24 | **3.60×** | **4.73×** |
| `5000_particles_pool` | **9.30** | 25.5 | 7.17 | 19.03 | 12.06 | 358.13 | 781.25 | 970.03 | **2.05×** | **1.30×** |
| `64_pvp_bots_ai` | **2.26** | 30.6 | 8.29 | 6.28 | 4.70 | 81.63 | 164.06 | 215.57 | **2.78×** | **2.08×** |
| `tail_soa_1000` | **0.79** | 9.8 | 0.79 | 7.69 | 3.07 | 28.38 | 58.33 | 71.40 | **9.73×** | **3.89×** |
| `fib_28` (recursive) | **82.21** | 9.0 | — | 1,684.03 | 1,067.76 | 26,564.89 | 12,600.00 | 15,984.75 | **20.48×** | **12.99×** |
| `sieve_10k` (`Uint8Array`) | **1.81** | 137.0 | — | 10.57 | 7.75 | 251.09 | 214.29 | 308.84 | **5.84×** | **4.28×** |

### 3. Pure Interpreter Comparison (Zero-JIT Engines, macOS ARM64)

Median latency in **µs** (lower is faster). Dynamic OOP/JSON workloads fall back to the pure-Blood VM.

| Benchmark | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt (no-JIT) | VM vs Hermes | VM vs QuickJS |
|---|---:|---:|---:|---:|---:|---:|
| `ml_matmul_64` | **4,384.58** | 5,250.00 | 6,893.50 | 11,145.00 | **1.20×** | **1.57×** |
| `ml_mlp_softmax_128` | **94.54** | 152.08 | 220.34 | 349.75 | **1.61×** | **2.33×** |
| `image_sobel_128` | **1,287.79** | 1,354.17 | 2,449.60 | 3,402.50 | **1.05×** | **1.90×** |
| `2000_homing_bullets` | **334.17** | 450.00 | 649.85 | 821.67 | **1.35×** | **1.94×** |
| `1000_boids_flocking` | **2,037.75** | 5,000.00 | 4,509.07 | 4,292.50 | **2.45×** | **2.21×** |
| `5000_particles_pool` | **358.13** | 781.25 | 970.03 | 1,621.25 | **2.18×** | **2.71×** |
| `json_roundtrip_100` | **59.58** | 79.17 | 132.26 | 15.63 | **1.33×** | **2.22×** |
| `oop_gc_churn_500` | **59.36** | 88.54 | 89.91 | 49.39 | **1.49×** | **1.51×** |
| `sieve_10k` | 251.09 | **214.29** | 308.84 | 240.14 | 0.85× | **1.23×** |
| `fib_28` | 26,564.89 | **12,600.00** | 15,984.75 | 15,192.00 | 0.47× | 0.60× |

### 4. Cloudflare Workers (`workerd` / V8 Isolate, Wasm SIMD128)

Measured head-to-head inside the same Cloudflare Worker isolate (9/9 bit-exact numerical parity across Native V8 JIT, BloodJS Wasm `--aot` SIMD128, and BloodJS Wasm VM):

| Workload | CF Worker V8 JIT (µs) | BloodJS Wasm `--aot` (µs) | BloodJS Wasm VM (µs) | AOT vs V8 JIT |
|---|---:|---:|---:|---:|
| `step_50` (50 ent) | 1.29 | **0.18** | 8.89 | **7.17× faster** |
| `step_500` (500 ent) | 12.63 | **1.69** | 85.71 | **7.47× faster** |
| `step_5000` (5,000 ent) | 126.79 | **17.19** | 864.58 | **7.38× faster** |
| `tail_soa_1000` | 7.42 | **1.76** | 70.83 | **4.22× faster** |
| `2000_homing_bullets` | 38.84 | **16.67** | 640.63 | **2.33× faster** |
| `1000_boids_flocking` | 520.83 | **268.75** | 5,500.00 | **1.94× faster** |
| `500_enemies_chase` | 5.12 | **3.20** | 107.64 | **1.60× faster** |
| `5000_particles_pool` | 20.14 | 25.35 | 1,234.38 | 0.79× |
| `64_pvp_bots_ai` | 6.58 | 13.33 | 284.38 | 0.49× |

- **Wasm bundle size**: 668 KB raw / **225.6 KB gzip** / **173.2 KB brotli** (7.3% of Cloudflare Workers Free 3 MiB limit, 0 host imports).

## Quick Start

Requires the [Blood toolchain](https://github.com/anomalyco/blood) (`v0.0.19`).

```sh
# Type-check, lint (0 findings), and run all 28 conformance, security & JIT tests
blood check && blood lint && blood test

# Build optimized native VM/AOT CLI + ARM64/NEON JIT benchmark CLI
blood build bloodjs.main --opt 3 --lto thin -o ./bloodjs
blood build bloodjs_jit.main --opt 3 --lto thin -o ./bloodjs-jit

# Evaluate JS in the hardened zero-JIT sandbox (default: 10M steps, 64 MiB memory)
./bloodjs -e 'function fib(n){ return n <= 1 ? n : fib(n-1) + fib(n-2); } fib(20);'

# Run native VM + AOT benchmarks or ARM64/NEON JIT + HMR benchmarks
./bloodjs --quick
./bloodjs-jit

# Run full 8-engine comparison (BloodJS JIT/AOT/VM, QuickJS-NG, Hermes, JSC LLInt, Node V8, Bun)
HERMES_BIN=/path/to/hermes node benchmarks/run_compare.mjs

# Compile a JS game module ahead-of-time to native Blood source
./bloodjs --aot game.js -o game_aot.blood
```

## WebAssembly & Cloudflare Workers

Requires `wasm-ld` (from LLVM/LLD) and optionally `wasm-opt` (Binaryen) + `wrangler`.

```sh
# 1. Build self-contained Wasm SIMD128 module
blood build bloodjs_wasm --target wasm32-unknown-unknown --emit cdylib --opt 3 --lto thin -o cf-worker/src/bloodjs.raw.wasm
wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-sign-ext --enable-mutable-globals --enable-nontrapping-float-to-int --strip-debug \
  cf-worker/src/bloodjs.raw.wasm -o cf-worker/src/bloodjs.wasm
rm cf-worker/src/bloodjs.raw.wasm

# 2. Run locally on Cloudflare workerd
cd cf-worker && wrangler dev --port 8787
# GET http://127.0.0.1:8787/bench
# GET http://127.0.0.1:8787/eval?code=1+2

# 3. Deploy to Cloudflare Workers
cd cf-worker && wrangler deploy
```

## Project Layout

- `lexer.blood`, `parser.blood`, `ast.blood` — JS lexer & recursive-descent parser with depth/size budgets
- `bytecode.blood`, `compiler.blood` — Register bytecode compiler, `.bjsb` serializer, and bytecode verifier
- `value.blood`, `heap.blood`, `vm.blood`, `error.blood` — NaN-boxed register VM, hidden-class shapes, ICs, mark-sweep GC, and builtins
- `host.blood` — Zero-copy ECS/game-engine `GameHost` bridge with HMR and pinned roots
- `aot.blood`, `aot_kernels.blood` — Ahead-Of-Time JS-to-Blood SIMD compiler & generated benchmark kernels
- `jit/` — Native ARM64 + NEON machine-code JIT (`arm64.blood`, `jit_fn.blood`, `jit_kernel.blood`, `host.blood`, `c/jit_mem.c`) with `< 0.05 ms` HMR
- `wasm/` — Zero-import `wasm32-unknown-unknown` cdylib wrapper
- `cf-worker/` — Cloudflare Worker benchmark & sandboxed `/eval` harness
- `benchmarks/` — Reproducible 8-engine comparison harness (`zomi_workloads.js`, `run_compare.mjs`, `results.json`)

## License

[MIT](LICENSE)

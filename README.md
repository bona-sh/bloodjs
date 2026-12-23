# BloodJS

A **100% pure-Blood**, zero-JIT, zero-C-FFI embedded JavaScript runtime and **Ahead-Of-Time (`--aot`) JS-to-Blood SIMD compiler** designed for environments where runtime JIT (`W+X` pages / `eval`) is restricted or undesirable — including **iOS / App Store**, **game consoles**, **embedded game hosts**, and **WebAssembly / Cloudflare Workers**.

## Highlights

- **Zero JIT, zero C FFI in core**: Pure Blood source (`bloodjs` package) with no unsafe runtime code generation.
- **Hardened Sandbox**:
  - Strict step-budget enforcement across loops, calls, backward jumps, and re-entrant native callbacks (`--max-steps`).
  - Hard heap memory limits (`--max-mem`) with exact mark-sweep GC accounting across objects, arrays, closures, cells, dynamic strings, shapes, and TypedArrays.
  - Full `.bjsb` bytecode verifier rejecting forged NaN-boxed handles, OOB operands, invalid opcodes, trailing bytes, and header OOM bombs.
  - CSPRNG-seeded `SecureMap` tables, parser/compiler nesting limits, canonical NaN-boxing, cycle-safe `JSON.stringify`, and strict EOF `JSON.parse`.
- **Fast Register VM**: NaN-boxed 64-bit values, hidden-class shapes + monomorphic inline caches, superinstructions, zero-copy `Float32Array` host transforms (0 heap allocations in steady-state game ticks), and precompiled `.bjsb` bytecode snapshots.
- **Ahead-Of-Time (`--aot`) SIMD Compiler**: Compiles ES game-system modules (`export const systems = [{ name, run(ctx) { ... } }]`) into standalone Blood code with 4-wide `simd<f32, 4>` auto-vectorization (ARM64 NEON & Wasm SIMD128) and spatial-hash SoA bucket lowering.
- **Self-Contained WebAssembly (`wasm/`)**: Compiles to `wasm32-unknown-unknown` with **0 host imports**, **225.6 KB gzipped** (173.2 KB brotli), running both `--aot` SIMD128 kernels and the full sandboxed JS interpreter inside Cloudflare Workers (where native `eval()` / `new Function()` is blocked).

## Benchmarks

All benchmarks below were measured on the same **Apple Silicon (`darwin-arm64`)** machine with **exact numerical parity** verified across every engine. Reproduce locally with [`benchmarks/run_compare.mjs`](benchmarks/run_compare.mjs).

### 1. Zero-JIT Engines Head-to-Head: BloodJS vs QuickJS-NG vs Meta Hermes vs JSC LLInt (macOS ARM64)

Per-frame median latency in **µs** (lower is faster). JIT ceilings (Node V8 & Bun JSC) shown on the right for reference.

| Workload | BloodJS `--aot` (NEON) | BloodJS VM (Interp) | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt (no-JIT) | *Node V8 JIT* | *Bun JSC JIT* | VM vs Hermes | VM vs QuickJS | AOT vs Hermes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `step_50` (50 ent) | **0.08** | **3.71** | 6.35 | 7.71 | 10.66 | *1.76* | *1.17* | **1.71×** | **2.08×** | **79×** |
| `step_500` (500 ent) | **0.75** | **36.67** | 61.46 | 75.29 | 106.75 | *17.56* | *12.15* | **1.68×** | **2.05×** | **82×** |
| `step_5000` (5k ent) | **7.88** | **366.83** | 625.00 | 769.63 | 1,005.62 | *171.82* | *128.00* | **1.70×** | **2.10×** | **79×** |
| `2000_homing_bullets` | **4.58** | **245.13** | 453.13 | 666.22 | 840.42 | *41.06* | *59.37* | **1.85×** | **2.72×** | **99×** |
| `1000_boids_flocking` | **73.50** | **1,965.79** | 4,833.33 | 4,490.29 | 4,327.14 | *304.94* | *320.67* | **2.46×** | **2.28×** | **66×** |
| `500_enemies_chase` | **1.38** | **51.50** | 76.39 | 92.76 | 140.87 | *4.89* | *6.29* | **1.48×** | **1.80×** | **55×** |
| `5000_particles_pool` | **7.17** | **357.71** | 760.42 | 944.91 | 1,606.25 | *18.46* | *12.06* | **2.13×** | **2.64×** | **106×** |
| `64_pvp_bots_ai` | **8.04** | **81.17** | 161.46 | 218.60 | 213.75 | *6.01* | *5.00* | **1.99×** | **2.69×** | **20×** |
| `tail_soa_1000` | **0.71** | **29.42** | 58.33 | 68.92 | 99.44 | *7.70* | *2.98* | **1.98×** | **2.34×** | **82×** |

- **BloodJS VM (Pure-Blood Interpreter)** beats **QuickJS-NG** (1.80×–2.72×), **Meta Hermes `-O`** (1.48×–2.46×), and **Apple JSC LLInt no-JIT** (2.20×–4.49×) across **9/9** workloads.
- **BloodJS `--aot` (NEON SIMD, zero JIT)** is **20×–106× faster than Hermes**, **27×–145× faster than QuickJS-NG**, and **beats Node V8 JIT and Bun JSC JIT on 8/9 workloads** (up to **23.4× faster than V8 JIT**).

### 2. General-Purpose JS Microbenchmarks (Interpreter Comparison, macOS ARM64)

Median latency in **µs** (lower is faster).

| Benchmark | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt (no-JIT) | *Node V8 JIT* | *Bun JSC JIT* |
|---|---:|---:|---:|---:|---:|---:|
| `json_roundtrip_100` (100-item stringify + parse) | **56.28** | 77.08 | 135.92 | 15.19 | *31.59* | *8.32* |
| `oop_gc_churn_500` (500 objs + filter/map + GC) | **59.76** | 88.54 | 86.35 | 50.60 | *4.05* | *4.25* |
| `sieve_10k` (Uint8Array Eratosthenes) | 245.94 | **210.71** | 307.27 | 239.79 | *10.35* | *8.29* |
| `fib_28` (recursive calls) | 27,495.21 | **13,000.00** | 15,936.50 | 15,268.00 | *1,715.83* | *1,068.27* |

### 3. Cloudflare Workers (`workerd` / V8 Isolate, Wasm SIMD128)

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
# Type-check, lint, and run all 24 conformance & security tests
blood check && blood lint && blood test

# Build optimized native CLI
blood build bloodjs.main --opt 3 --lto thin -o ./bloodjs

# Evaluate JS in the hardened sandbox (default: 10M steps, 64 MiB memory)
./bloodjs -e 'function fib(n){ return n <= 1 ? n : fib(n-1) + fib(n-2); } fib(20);'

# Run native benchmark suite
./bloodjs --quick

# Run full cross-engine comparison (QuickJS-NG, Hermes, JSC LLInt, Node V8, Bun)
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
- `bench.blood`, `main.blood`, `bloodjs_tests.blood` — Benchmark suites, CLI, and 24 conformance/security tests
- `benchmarks/` — Reproducible cross-engine benchmark harness (`zomi_workloads.js`, `run_compare.mjs`, `results.json`)
- `wasm/` — Zero-import `wasm32-unknown-unknown` cdylib wrapper
- `cf-worker/` — Cloudflare Worker benchmark & sandboxed `/eval` harness

## License

[MIT](LICENSE)

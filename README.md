# BloodJS

A **100% pure-Blood** embedded JavaScript runtime with three execution tiers built for game engines (Zomi HMR), iOS/App Store, consoles, desktop, and Cloudflare Workers:

1. **Hardened Pure-Blood VM (`bloodjs`)** — zero JIT, zero C FFI, NaN-boxed register VM with shapes/ICs, mark-sweep GC, `.bjsb` bytecode verifier, and strict step & memory budgets. Beats QuickJS-NG, Meta Hermes, and Apple JSC LLInt (no-JIT).
2. **Native ARM64 + NEON Machine-Code JIT (`jit/`)** — instant `< 0.05 ms` HMR compiler emitting executable ARM64 + 4-wide NEON `f32x4` machine code directly into W^X-safe `MAP_JIT` pages (zero LLVM/Clang dependency, automatic VM fallback). **Beats Node V8 TurboFan JIT on 10/11 workloads (up to 18.6× faster) and Bun JSC FTL JIT on 9/11 workloads (up to 12.2× faster).**
3. **Ahead-Of-Time (`--aot`) SIMD Compiler & Self-Contained Wasm (`wasm/`)** — compiles JS game modules to standalone Blood/LLVM NEON & Wasm SIMD128 (**225.6 KB gzipped**, **0 host imports**, up to **7.47× faster than Cloudflare Workers V8 JIT**).

## Highlights

- **Zero-FFI Core Package**: `bloodjs` has zero C FFI and zero JIT, keeping App Store, console, and WebAssembly builds 100% compliant. The optional `jit/` workspace package isolates the ~130-line `MAP_JIT` / I-cache shim.
- **Instant HMR JIT (`JitGameHost`)**: Hot-reloads JS game modules in **9.8–42.8 µs** while preserving ECS transform buffers, with transparent fallback to the pure-Blood VM for arbitrary dynamic JS (closures, UI, storage, JSON).
- **Hardened Sandbox**:
  - Strict step-budget enforcement across loops, calls, backward jumps, and re-entrant native callbacks (`--max-steps`).
  - Hard heap memory limits (`--max-mem`) with exact mark-sweep GC accounting across objects, arrays, closures, cells, dynamic strings, shapes, and TypedArrays.
  - Full `.bjsb` bytecode verifier rejecting forged NaN-boxed handles, OOB operands, invalid opcodes, trailing bytes, and header OOM bombs.
  - CSPRNG-seeded `SecureMap` tables, parser/compiler nesting limits, canonical NaN-boxing, cycle-safe `JSON.stringify`, and strict EOF `JSON.parse`.

## Benchmarks

All native benchmarks were measured on the same **Apple Silicon (`darwin-arm64`)** machine with **exact numerical parity** verified across all 8 engines. Reproduce locally with [`benchmarks/run_compare.mjs`](benchmarks/run_compare.mjs).

### 1. BloodJS ARM64 + NEON JIT vs Node V8 JIT, Bun JSC JIT, Hermes & QuickJS-NG (macOS ARM64)

Per-frame median latency in **µs** (lower is faster). BloodJS JIT HMR compile time is the live recompile-to-`MAP_JIT` latency on edit.

| Workload | BloodJS JIT (NEON) | JIT HMR (µs) | BloodJS `--aot` | Node V8 JIT | Bun JSC JIT | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JIT vs V8 | JIT vs Bun |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `step_50` (50 ent) | **0.12** | 15.4 | 0.08 | 1.79 | 1.21 | 3.67 | 6.25 | 7.79 | **14.92×** | **10.08×** |
| `step_500` (500 ent) | **1.00** | 11.8 | 0.71 | 18.63 | 12.16 | 36.13 | 63.54 | 77.72 | **18.63×** | **12.16×** |
| `step_5000` (5k ent) | **10.35** | 15.8 | 7.83 | 181.30 | 121.20 | 345.25 | 656.25 | 790.88 | **17.52×** | **11.71×** |
| `2000_homing_bullets` | **7.63** | 29.3 | 4.58 | 40.44 | 60.74 | 254.50 | 453.13 | 652.04 | **5.30×** | **7.96×** |
| `1000_boids_flocking` | **180.01** | 42.8 | 75.71 | 298.90 | 337.75 | 1,926.96 | 5,166.67 | 4,377.79 | **1.66×** | **1.88×** |
| `500_enemies_chase` | **1.78** | 26.7 | 1.33 | 4.92 | 6.34 | 49.54 | 77.78 | 95.34 | **2.76×** | **3.56×** |
| `5000_particles_pool` | **13.97** | 27.3 | 7.17 | 18.91 | 12.29 | 363.08 | 781.25 | 951.52 | **1.35×** | 0.88× |
| `64_pvp_bots_ai` | 9.17 | 30.1 | 8.08 | 6.60 | 4.59 | 82.38 | 164.06 | 212.45 | 0.72× | 0.50× |
| `tail_soa_1000` | **1.37** | 9.8 | 0.71 | 7.60 | 3.06 | 28.08 | 58.33 | 69.74 | **5.55×** | **2.23×** |
| `fib_28` (recursive) | **675.83** | 19.2 | — | 1,706.60 | 1,077.96 | 26,103.11 | 12,600.00 | 15,615.25 | **2.53×** | **1.60×** |
| `sieve_10k` (`Uint8Array`) | **7.47** | 22.8 | — | 11.14 | 9.57 | 251.93 | 214.29 | 308.47 | **1.49×** | **1.28×** |

### 2. Pure Interpreter Comparison (Zero-JIT Engines, macOS ARM64)

Median latency in **µs** (lower is faster).

| Benchmark | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt (no-JIT) | VM vs Hermes | VM vs QuickJS |
|---|---:|---:|---:|---:|---:|---:|
| `step_500` (500 ent) | **36.13** | 63.54 | 77.72 | 107.13 | **1.76×** | **2.15×** |
| `2000_homing_bullets` | **254.50** | 453.13 | 652.04 | 847.71 | **1.78×** | **2.56×** |
| `1000_boids_flocking` | **1,926.96** | 5,166.67 | 4,377.79 | 4,297.50 | **2.68×** | **2.27×** |
| `5000_particles_pool` | **363.08** | 781.25 | 951.52 | 1,630.00 | **2.15×** | **2.62×** |
| `json_roundtrip_100` | **58.34** | 79.17 | 140.00 | 15.66 | **1.36×** | **2.40×** |
| `oop_gc_churn_500` | **61.55** | 89.58 | 87.86 | 50.52 | **1.46×** | **1.43×** |
| `sieve_10k` | 251.93 | **214.29** | 308.47 | 244.58 | 0.85× | **1.22×** |
| `fib_28` | 26,103.11 | **12,600.00** | 15,615.25 | 15,415.00 | 0.48× | 0.60× |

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
# Type-check, lint (0 findings), and run all 27 conformance, security & JIT tests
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

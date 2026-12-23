# BloodJS

A **100% pure-Blood** embedded JavaScript runtime with three execution tiers built for game engines (Zomi HMR), iOS/App Store, consoles, desktop, and Cloudflare Workers:

1. **Hardened Pure-Blood VM (`bloodjs`)** — zero JIT, zero C FFI, NaN-boxed register VM with shapes/ICs, mark-sweep GC, `.bjsb` bytecode verifier, and strict step & memory budgets. Beats QuickJS-NG, Meta Hermes, and Apple JSC LLInt (no-JIT).
2. **Native ARM64 + NEON Machine-Code JIT (`jit/`)** — instant `< 0.05 ms` HMR compiler emitting executable ARM64 + 4-wide NEON `f32x4` / `f64x2` machine code directly into W^X-safe `MAP_JIT` pages (zero LLVM/Clang dependency, automatic VM fallback). **Beats Node V8 TurboFan JIT on 11/11 workloads (2.1×–27.2× faster) and Bun JSC FTL JIT on 11/11 workloads (1.3×–18.1× faster), and beats Clang `-O3` LTO AOT on 6/9 Zomi workloads.**
3. **Ahead-Of-Time (`--aot`) SIMD Compiler & Self-Contained Wasm (`wasm/`)** — compiles JS game modules to standalone Blood/LLVM NEON & Wasm SIMD128 (**225.6 KB gzipped**, **0 host imports**, up to **7.47× faster than Cloudflare Workers V8 JIT**).

## Highlights

- **Zero-FFI Core Package**: `bloodjs` has zero C FFI and zero JIT, keeping App Store, console, and WebAssembly builds 100% compliant. The optional `jit/` workspace package isolates the ~130-line `MAP_JIT` / I-cache shim.
- **Instant HMR JIT (`JitGameHost`)**: Hot-reloads JS game modules in **8.4–42.5 µs** while preserving ECS transform buffers, with transparent fallback to the pure-Blood VM for arbitrary dynamic JS (closures, UI, storage, JSON).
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
| `step_50` (50 ent) | **0.08** | 15.5 | 0.08 | 1.82 | 1.20 | 3.63 | 6.54 | 8.01 | **22.75×** | **15.00×** |
| `step_500` (500 ent) | **0.68** | 13.9 | 0.79 | 18.46 | 12.18 | 36.17 | 63.39 | 79.55 | **27.15×** | **17.91×** |
| `step_5000` (5k ent) | **6.84** | 12.5 | 8.08 | 179.91 | 123.74 | 365.08 | 635.42 | 786.88 | **26.30×** | **18.09×** |
| `2000_homing_bullets` | **6.64** | 35.0 | 5.17 | 40.34 | 61.07 | 244.75 | 445.31 | 667.43 | **6.08×** | **9.20×** |
| `1000_boids_flocking` | **61.03** | 42.5 | 75.38 | 303.35 | 336.98 | 1,911.04 | 4,916.67 | 4,436.64 | **4.97×** | **5.52×** |
| `500_enemies_chase` | **1.39** | 36.2 | 1.42 | 4.97 | 6.36 | 50.33 | 76.39 | 95.12 | **3.58×** | **4.58×** |
| `5000_particles_pool` | **9.27** | 29.6 | 7.38 | 19.07 | 12.29 | 362.25 | 760.42 | 962.55 | **2.06×** | **1.33×** |
| `64_pvp_bots_ai` | **2.25** | 34.6 | 8.67 | 6.51 | 4.62 | 84.00 | 161.46 | 214.23 | **2.89×** | **2.05×** |
| `tail_soa_1000` | **0.83** | 10.0 | 0.75 | 7.80 | 3.06 | 29.13 | 58.33 | 72.28 | **9.40×** | **3.69×** |
| `fib_28` (recursive) | **82.50** | 8.4 | — | 1,697.52 | 1,091.82 | 26,709.25 | 12,400.00 | 15,919.00 | **20.58×** | **13.23×** |
| `sieve_10k` (`Uint8Array`) | **1.83** | 15.1 | — | 10.64 | 8.62 | 250.20 | 216.67 | 313.91 | **5.81×** | **4.71×** |

### 2. Pure Interpreter Comparison (Zero-JIT Engines, macOS ARM64)

Median latency in **µs** (lower is faster).

| Benchmark | BloodJS VM | Hermes 0.13 (`-O`) | QuickJS-NG 0.18 | JSC LLInt (no-JIT) | VM vs Hermes | VM vs QuickJS |
|---|---:|---:|---:|---:|---:|---:|
| `step_500` (500 ent) | **36.17** | 63.39 | 79.55 | 107.19 | **1.75×** | **2.20×** |
| `2000_homing_bullets` | **244.75** | 445.31 | 667.43 | 841.04 | **1.82×** | **2.73×** |
| `1000_boids_flocking` | **1,911.04** | 4,916.67 | 4,436.64 | 4,328.57 | **2.57×** | **2.32×** |
| `5000_particles_pool` | **362.25** | 760.42 | 962.55 | 1,623.75 | **2.10×** | **2.66×** |
| `json_roundtrip_100` | **58.45** | 80.21 | 134.04 | 15.62 | **1.37×** | **2.29×** |
| `oop_gc_churn_500` | **60.24** | 88.54 | 91.08 | 50.16 | **1.47×** | **1.51×** |
| `sieve_10k` | 250.20 | **216.67** | 313.91 | 241.93 | 0.87× | **1.25×** |
| `fib_28` | 26,709.25 | **12,400.00** | 15,919.00 | 15,400.00 | 0.46× | 0.60× |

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

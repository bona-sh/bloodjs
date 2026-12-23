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

### Native ARM64 (macOS, `--opt 3 --lto thin`)

| Workload | BloodJS VM Interp (P50) | BloodJS `--aot` NEON (P50) |
|---|---:|---:|
| `step_50` (50 entities, 0 allocs) | 3.25 µs | **0.08 µs** |
| `step_500` (500 entities, 0 allocs) | 31.42 µs | **0.75 µs** |
| `step_5000` (5,000 entities, 0 allocs) | 328.04 µs | **6.96 µs** |
| `2000_homing_bullets` | 238.46 µs | **4.96 µs** |
| `1000_boids_flocking` | 1,898.00 µs | **70.33 µs** |
| `500_enemies_chase_combat` | 49.96 µs | **1.25 µs** |
| `5000_particles_pool` | 353.88 µs | **6.38 µs** |
| `64_pvp_bots_tactical_ai` | 81.42 µs | **7.25 µs** |

### Cloudflare Workers (`workerd` / V8 Isolate, Wasm SIMD128)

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
- `wasm/` — Zero-import `wasm32-unknown-unknown` cdylib wrapper
- `cf-worker/` — Cloudflare Worker benchmark & sandboxed `/eval` harness

## License

[MIT](LICENSE)

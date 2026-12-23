<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**A JavaScript runtime you can confine, pause, and resume — with AOT for shipping and a microsecond JIT for hot reload.**

BloodJS runs untrusted JavaScript with no ambient access: no filesystem, network, process, or timers. Scripts can only call the functions you hand them. A script waiting on one of those calls can be saved to a few kilobytes and resumed later, in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C FFI. Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs       # Confined VM + snapshots (universal Wasm)
npm install bloodjs-jit   # Optional ARM64 + NEON JIT (macOS arm64; Linux arm64 via CI)
```

## Quick start

```ts
import { Runtime } from "bloodjs";

const runtime = Runtime.make({
  maxSteps: 10_000_000,
  maxMemoryBytes: 32 * 1024 * 1024,
  globals: {
    tools: {
      getUser: async (id: string) => ({ id, name: "Ada" }),
      getOrders: async (id: string) => [{ total: 40 }, { total: 2 }],
    },
  },
});

const result = await runtime.execute(`
  const [user, orders] = await Promise.all([
    tools.getUser("u_1"),
    tools.getOrders("u_1"),
  ]);
  return { name: user.name, total: orders.reduce((sum, o) => sum + o.total, 0) };
`);
// { ok: true, value: { name: "Ada", total: 42 }, logs: [] }
```

Host calls inside `Promise.all` run concurrently. Infinite loops and runaway allocations come back as `{ ok: false, error }`.

### Pause here, resume anywhere

```ts
import { Sandbox } from "bloodjs";

const paused = await Sandbox.start(
  `const ok = await tools.approve("deploy");
   return ok ? "shipped" : "cancelled";`,
  { namespaces: { tools: [["approve", 1]] } }
);

const [call] = paused.pendingCalls; // store this next to the bytes
const bytes = paused.toBytes();

// Later, in another process:
const restored = await Sandbox.fromBytes(bytes);
const done = restored.step([{ promiseId: call.promiseId, ok: true, value: true }]);
done.value; // "shipped"
```

Snapshots use `BJSS` v1, a compact binary format that is checksummed and structurally verified on load. The checksum catches corruption, not tampering, so sign snapshots that cross a trust boundary.

## Built for game engines: VM, AOT for shipping, JIT for hot reload

BloodJS was originally built to embed inside a game engine, where scripting has to satisfy three conflicting demands at once:

| Tier | Built for | How it works |
|---|---|---|
| **Confined VM** *(default)* | Untrusted scripts, AI agents, plugins, general JS | Pure-Blood register VM with zero JIT, hard step & memory limits, `async`/`await`, and `BJSS` snapshots. Safe anywhere runtime codegen is forbidden. |
| **AOT (`--aot`)** | Shipping to **iOS App Store, game consoles, Wasm & Cloudflare Workers** | Compiles numeric/ECS JS modules ahead of time into typed Blood → native ARM64/x86 SIMD or **Wasm SIMD128**. Zero JIT, zero warm-up, predictable frame budgets. |
| **ARM64 + NEON JIT** (`bloodjs-jit`) | **Instant dev / HMR feedback loops** in editors and simulations | Directly emits executable ARM64 scalar + 4-wide NEON machine code in **9–38 µs** (no LLVM, no warm-up), so editing a live gameplay script hot-reloads without dropping a frame. Unsupported JS falls back transparently to the VM. |

The VM is the default and is what `bloodjs` on npm runs. The JIT lives in the separate `jit/` (`bloodjs-jit`) package with a tiny W^X memory shim, keeping the core engine 100% free of C FFI.

## Benchmarks

### 1. Confined VM (no JIT) vs QuickJS-NG, Hermes, Apple JSC & Psychoscript

| Metric | **BloodJS** | QuickJS-NG | Hermes 0.13 (`-O`) | Apple JSC (no-JIT) | Psychoscript 0.20 |
|---|---:|---:|---:|---:|---:|
| **19-workload CPU geomean** (no JIT) | **1.00×** *(19/19)* | 2.57× slower | 1.87× slower | 2.72× slower *(18/19)* | >15× slower |
| **Warm agent sandbox P50** (native pool) | **0.056 ms** (`216×`) | 12.19 ms *(WASI)* | – | – | – |
| **Warm agent sandbox P50** (npm Wasm) | **0.21 ms** (`58×`) | 12.19 ms *(WASI)* | – | – | – |
| **291 real LLM codemode scripts** (`291/291` parity) | **43.1 ms** (`80.3×`) | 3,458 ms *(WASI)* | – | – | – |
| **Cold start** (regex + Promise + JSON) | **2.41 ms** | 4.07 ms | – | – | 37.65 ms |
| **Pause → save → restore → resume** | **21.7 µs / 2.7 KB** | not built in | not built in | not built in | 663 µs / 6.3 KB |
| **`Promise.all` host fan-out** (in-VM P50) | **2.96 µs** | – | – | – | 33.67 µs |

<sub>Measured on Apple Silicon (`darwin-arm64`). Psychoscript runs on Bun. "–" means not measured. BloodJS no-JIT VM wins **19/19** against QuickJS-NG, **19/19** against Meta Hermes `-O`, and **19/19** against Psychoscript — including `19.93 µs` on `json_roundtrip_100` (faster than Node V8's `35.93 µs`) and `5.82 ms` on `fib(28)` (`2.73×` faster than QuickJS).</sub>

### 2. AOT & ARM64 NEON JIT vs V8 TurboFan, Bun JSC & Wasm JIT

For hot numeric, ECS, physics, DSP, and ML loops, BloodJS compiles JavaScript directly to native SIMD — beating full tier-2 JIT compilers (**Node V8 TurboFan**: `7.58×` geomean; **Bun JSC FTL**: `5.58×` geomean) on **17/17** kernels with `11.5–42.3 µs` compile times, and beating **V8 JIT** on **9/9** kernels even when compiled ahead of time to zero-JIT **Wasm SIMD128**:

| Workload | **BloodJS JIT** (NEON) | JIT HMR compile | **BloodJS `--aot`** (native / Wasm) | Node V8 JIT | Bun JSC JIT | JIT vs V8 |
|---|---:|---:|---:|---:|---:|---:|
| **ECS 5,000 entities** | **6.87 µs** | 14.6 µs | 8.38 / 12.69 µs | 173.40 µs | 120.28 µs | **25.2×** |
| **Recursive `fib(28)`** | **72.67 µs** | 23.3 µs | – | 1,655.61 µs | 1,085.54 µs | **22.8×** |
| **Audio FM Synth 4096** | **6.30 µs** | 14.6 µs | – | 79.17 µs | 33.96 µs | **12.6×** |
| **SGEMM Matmul 64×64** | **28.34 µs** | 18.0 µs | – | 196.12 µs | 133.77 µs | **6.92×** |
| **Black-Scholes 4096** | **16.49 µs** | 30.1 µs | – | 114.10 µs | 72.05 µs | **6.92×** |
| **2,000 Homing Bullets** | **6.57 µs** | 42.3 µs | **5.13** / 8.00 µs | 39.20 µs | 59.75 µs | **5.97×** |
| **64 PvP Bots AI** | **2.20 µs** | 32.7 µs | **1.67 / 1.87 µs** | 6.01 µs | 4.65 µs | **2.73×** *(AOT 3.60×)* |
| **5,000 Particles Pool** | **9.39 µs** | 30.8 µs | **6.71 / 9.25 µs** | 18.67 µs | 12.06 µs | **1.99×** *(AOT 2.78×)* |

<sub>Lower µs is faster. AOT and JIT target numeric / `TypedArray` / ECS kernels; general dynamic JS runs on the confined VM. Full 19-workload tables (including workloads where the VM loses) and reproduction scripts are in [`benchmarks/`](benchmarks/).</sub>

## Tested like a sandbox should be

BloodJS uses Blood's `pkg/verify` plus differential ECMA-262 conformance testing:

- **Model checking:** every state of a concurrent `Promise.all` model is explored and checked against the real sandbox, including garbage collection and snapshot round-trips.
- **Fuzzing:** the parser, compiler, VM, RegExp engine, and bytecode and snapshot loaders are fuzzed for crashes (`blood test --fuzz`).
- **Contracts:** `requires`/`ensures` clauses guard the NaN-boxed value representation, so a number can't be mistaken for an object handle.
- **Allocation budgets:** `@budget(max_heap_allocs: 0)` traps on any heap allocation in steady-state hot paths.
- **Mutation testing:** a deliberately broken sandbox mutant must be caught, or the suite fails.
- **ECMA-262 differential suite:** [`conformance/`](conformance/) runs 370+ ES5.1 + ES2015–ES2020 tests head-to-head against Node/V8 in CI across Linux x64, Linux arm64, and macOS arm64.

## Language support

BloodJS targets **ES5.1 Strict + ES2015 (ES6) Core + ES2017–ES2020 essentials**: `async`/`await`, `Promise.{all,race,allSettled}`, destructuring, rest/spread, template literals, optional chaining (`?.`), nullish coalescing (`??`), `Map`/`Set` iteration, `class`/`extends`/`super`, typed arrays, `Array`/`String`/`Object`/`Number`/`Math` ES6+ standard libraries, and a ReDoS-bounded ES2018+ RegExp engine (lookahead, lookbehind, named capture groups, backreferences, `g/i/m/s/y/u` flags).

Not supported yet: generators, `for await`, private class fields, `BigInt` arithmetic, `Symbol`, `Proxy`, `WeakMap`, and dynamic `eval` / `Function` / `import()` (intentionally excluded for confinement).

## Build from source

Requires the [Blood toolchain](https://github.com/anomalyco/blood) `v0.0.19`.

```sh
blood check && blood test
blood build bloodjs.main --opt 3 --lto thin -o ./bloodjs

# Run code in the confined VM
./bloodjs -e '[1, 2, 3].map(n => n * 2).join(",")'
./bloodjs --async -e 'return await Promise.all([1, 2])'
./bloodjs --max-steps 1000 -e 'while (true) {}'   # StepBudgetExceeded
```

Compile a numeric kernel ahead of time (for iOS, consoles, Wasm, or Cloudflare Workers):

```js
// game.js
export const systems = [{
  run(ctx) {
    const t = ctx.transforms;
    for (let i = 0; i < t.length; i += 12) t[i] += ctx.dt;
  }
}];
```

```sh
./bloodjs --aot game.js -o game_aot.blood
```

Build the ARM64 + NEON JIT and run its benchmarks:

```sh
cd jit && blood build bloodjs_jit.main --opt 3 --lto thin -o ../bloodjs-jit
../bloodjs-jit
```

## Repository

- **Root `.blood` files:** the VM, compiler, sandbox, snapshots, RegExp engine, and AOT compiler
- **[`jit/`](jit/):** ARM64 and 4-wide NEON JIT (macOS arm64 + Linux arm64)
- **[`wasm/`](wasm/):** WebAssembly build (zero imports)
- **[`packages/bloodjs/`](packages/bloodjs/):** universal npm package (`bloodjs`)
- **[`packages/bloodjs-jit/`](packages/bloodjs-jit/):** native JIT npm package (`bloodjs-jit`)
- **[`conformance/`](conformance/):** ECMA-262 differential conformance suite vs Node/V8
- **[`cf-worker/`](cf-worker/):** Cloudflare Workers example and benchmarks
- **[`benchmarks/`](benchmarks/):** workloads and full results

## License

[MIT](LICENSE)

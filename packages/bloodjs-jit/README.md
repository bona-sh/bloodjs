<p align="center">
  <img src="https://raw.githubusercontent.com/julionav/bloodjs/main/assets/banner.png" alt="BloodJS — ARM64 + NEON JIT" width="100%" />
</p>

# bloodjs-jit

**Native ARM64 + 4-wide NEON JIT compiler for [BloodJS](https://github.com/julionav/bloodjs).**

Emits executable ARM64 scalar and NEON SIMD machine code directly from JavaScript in microseconds (no LLVM, no Clang, no `node-gyp`). JavaScript it can't compile runs in the BloodJS VM instead, and the result says which one ran (`usedJit`, and `fallbackReason` for functions). A kernel that declares a `var` twice, hides a module-level name, or uses other features the compiler can't follow exactly also runs in the VM.

> **Only run code you trust.** Compiled code has no step or memory limit. For untrusted scripts, use [`bloodjs`](https://www.npmjs.com/package/bloodjs).

- **In-process on Bun:** loads the prebuilt `libbloodjs_jit.dylib` directly via `bun:ffi`
- **Native CLI on Node:** invokes the bundled native `bloodjs-jit` binary with zero build step
- **C-ABI header included:** `resolveNativePaths()` exposes `dylibPath` and `headerPath` (`bloodjs_jit.h`) for C/Rust/Zig embedders

> Currently ships prebuilt binaries for **macOS Apple Silicon (`darwin-arm64`)**. For universal Wasm (Linux, Windows, Cloudflare Workers, browsers), install [`bloodjs`](https://www.npmjs.com/package/bloodjs).

```sh
npm install bloodjs-jit
```

## Quick start

```ts
import { compileAndRunFn, runKernel, runBenchmarks } from "bloodjs-jit";

// 1. JIT-compile and call a numeric JS function
const fib = await compileAndRunFn(
  `function fib(n) { if (n <= 1) return n; return fib(n - 1) + fib(n - 2); }`,
  "fib",
  28
);
// { ok: true, value: 317811, usedJit: true, backend: "bun:ffi" | "native-cli", ... }

// 2. JIT-compile a Float32Array numeric/ECS kernel to 4-wide NEON
const kernel = await runKernel(
  `export const systems = [{
    run(ctx) {
      const t = ctx.transforms;
      let acc = 0;
      for (let i = 0; i < t.length; i += 12) {
        t[i] += ctx.dt;
        acc += t[i];
      }
      ctx.hud.score = acc;
    }
  }];`,
  { entities: 500, frames: 100 }
);
// { ok: true, usedJit: true, score: 1008.77..., compileUs: ..., perFrameUs: ... }

// 3. Run the 17-workload ARM64 + NEON benchmark suite
const rows = await runBenchmarks();
```

Or run directly from the CLI:

```sh
npx bloodjs-jit
npx bloodjs-jit --eval-fn fib 28 -e 'function fib(n){return n<=1?n:fib(n-1)+fib(n-2);}'
```

## Numeric results

- **Functions** (`compileAndRunFn`) give the same result as JavaScript. If the JIT can't guarantee that, the function runs in the VM.
- **Kernels** (`runKernel`) compute in 32-bit floats, so results can differ from JavaScript by rounding. In a chaotic simulation, that difference grows over time.
- **`Math.sin` and `Math.cos` in kernels** are accurate for small angles only. The error is about 0.00002 at 1,000 and 0.0003 at 10,000, and the result is meaningless by 10 billion. Keep angles within a few turns of zero.
- **Values too big for a 32-bit float** (above about 3.4 × 10³⁸) become `Infinity` or `NaN` in kernels.
- **Whole numbers** are exact on their own, but one above 16,777,216 is rounded when it's used in float math.
- **Very small results** of `Math.exp` (below about 1.7 × 10⁻³⁸) become 0, and `Math.log` is inaccurate below about 1.2 × 10⁻³⁸.
- **Negative zero** isn't kept in whole-number variables, so `1 / -0` can give `Infinity`.

## Performance (macOS arm64)

On 17 numeric kernels, the JIT is **6.2× faster than Node's V8** and **4.6× faster than Bun's JSC** by geomean. It wins 15 of 17 against each and loses on `1000_boids_flocking` and `64_pvp_bots_ai`. Compiling a kernel takes 11–120 µs.

These are the kinds of loops the JIT was built for, and 32-bit math is part of the lead. [Full tables and scripts](https://github.com/julionav/bloodjs/tree/main/benchmarks).

## License

MIT

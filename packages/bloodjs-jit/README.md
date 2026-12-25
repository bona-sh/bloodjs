<p align="center">
  <img src="https://raw.githubusercontent.com/julionav/bloodjs/main/assets/banner.png" alt="BloodJS — ARM64 + NEON JIT" width="100%" />
</p>

# bloodjs-jit

**Native JIT compiler for [BloodJS](https://github.com/julionav/bloodjs).**

Emits ARM64 or x86-64 machine code directly from JavaScript in about a millisecond or less, with no LLVM, Clang, or `node-gyp`. Loops whose iterations don't depend on each other run four at a time, with NEON or AVX2. JavaScript it can't compile exactly runs in the BloodJS VM instead, and the result says which one ran (`usedJit`).

> **Only run code you trust.** Compiled code has no step or memory limit. For untrusted scripts, use [`bloodjs`](https://www.npmjs.com/package/bloodjs).

- **In-process on Bun:** loads the prebuilt `libbloodjs_jit.dylib` directly via `bun:ffi`
- **Native CLI on Node:** invokes the bundled native `bloodjs-jit` binary with zero build step
- **C-ABI header included:** `resolveNativePaths()` exposes `dylibPath` and `headerPath` (`bloodjs_jit.h`) for C/Rust/Zig embedders

> Currently ships prebuilt binaries for **macOS Apple Silicon (`darwin-arm64`)**. On Linux x86-64, [download](https://github.com/julionav/bloodjs/releases) the JIT or build it from source. For universal Wasm (Linux, Windows, Cloudflare Workers, browsers), install [`bloodjs`](https://www.npmjs.com/package/bloodjs).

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

// 2. JIT-compile a numeric kernel over a Float32Array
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

- **Functions and kernels give the BloodJS VM's result bit for bit.** They compute in 64-bit floats, as JavaScript does. Code for which the JIT can't guarantee that runs in the VM.
- **`Math.sin` and similar functions** can differ from Node's in the last digit, because BloodJS has its own implementation of them.
- **Up to 0.2.0**, kernels computed in 32-bit floats, so their results could differ from JavaScript.

## Performance

On 17 numeric kernels, the JIT is **2.8× faster than Node's V8** and **2.2× faster than Bun's JSC** by geomean. It wins 15 of 17 against V8 and 14 of 17 against JSC. That was measured on Linux x86-64, where the same compiler emits AVX instead of NEON code. We haven't measured this version on a Mac yet.

These are the kinds of loops the JIT was built for. [Full tables and scripts](https://github.com/julionav/bloodjs/tree/main/benchmarks).

## License

MIT

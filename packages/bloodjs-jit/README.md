<p align="center">
  <img src="https://raw.githubusercontent.com/julionav/bloodjs/main/assets/banner.png" alt="BloodJS — ARM64 + NEON JIT" width="100%" />
</p>

# bloodjs-jit

**Native ARM64 + 4-wide NEON JIT compiler for [BloodJS](https://github.com/julionav/bloodjs).**

Emits executable ARM64 scalar and NEON SIMD machine code directly from JavaScript in microseconds (no LLVM, no Clang, no `node-gyp`). Unsupported JS falls back transparently to the pure-Blood VM.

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
// { ok: true, value: 317811, backend: "bun:ffi" | "native-cli" }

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
      ctx.ui.setText("score", acc);
    }
  }];`,
  { entities: 500, frames: 100 }
);
// { ok: true, usedJit: true, compileUs: ..., perFrameUs: ... }

// 3. Run the 17-workload ARM64 + NEON benchmark suite
const rows = await runBenchmarks();
```

Or run directly from the CLI:

```sh
npx bloodjs-jit
npx bloodjs-jit --eval-fn fib 28 -e 'function fib(n){return n<=1?n:fib(n-1)+fib(n-2);}'
```

## Performance (macOS arm64)

Beats Node's V8 TurboFan JIT on **17/17** numeric and gameplay kernels (**2.1–24.3× faster**) and Bun's JSC FTL JIT on **17/17** (**1.3–17.0× faster**), with **9–38 µs** hot-reload compile time on 16 of 17 kernels. Full tables in [`benchmarks/`](https://github.com/julionav/bloodjs/tree/main/benchmarks).

## License

MIT

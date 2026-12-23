<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**A JavaScript runtime you can confine, pause, and resume.**

BloodJS runs untrusted JavaScript with no ambient access: no filesystem, network, process, or timers. Scripts can only call the functions you hand them. A script waiting on one of those calls can be saved to a few kilobytes and resumed later, in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C FFI. Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs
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

## Three ways to run

| Tier | Use it for | How it works |
|---|---|---|
| **Confined VM** | Untrusted and general-purpose JS | A register VM with no JIT, plus hard step and memory limits. Suits platforms that forbid runtime code generation. |
| **AOT** (`--aot`) | Numeric kernels known at build time | Compiles JS modules to Blood source, then to native NEON or Wasm SIMD128. |
| **ARM64 JIT** (`jit/`) | Hot-reloading numeric kernels | Emits ARM64 and NEON code directly, without LLVM. Unsupported code falls back to the VM. |

The VM is the default, and it is what the npm package runs. The JIT is a separate package with a small C shim for executable memory, so the core stays free of FFI.

## How it compares

| | **BloodJS** | QuickJS | Psychoscript 0.20 | Hermes 0.13 |
|---|---:|---:|---:|---:|
| 19 workloads, no JIT (geomean) | **1×** | 1.78× slower | 11.07× slower | 1.29× slower |
| Real agent script (average of 175) | **5.7 µs** | 12.0 µs | 10.3 µs | – |
| Cold start | **2.4 ms** | 4.1 ms | 37.7 ms | – |
| Suspend, save, restore, resume | **21.7 µs / 2.7 KB** | not built in | 663 µs / 6.3 KB | not built in |
| `Promise.all` host calls (P50) | **3.0 µs** | – | 33.7 µs | – |
| Compiles JS to native code | **AOT and JIT** | no | no | no (bytecode) |

<sub>Native BloodJS build on macOS arm64. Psychoscript runs on Bun. "–" means not measured.</sub>

On the agent scripts, BloodJS matched QuickJS output bit for bit on 175 of 175.

It doesn't win everything. QuickJS is faster at recursive `fib(28)`, Psychoscript at JSON round-trips, and Hermes on 5 of the 19 workloads.

**With native compilation**, the ARM64 JIT beats Node's V8 and Bun's JSC on all 17 compute and gameplay kernels we tested: 2.1–24.3× faster than V8 and 1.3–17.0× faster than Bun. Compiling took 9–38 µs on 16 of the 17. On Cloudflare Workers, AOT SIMD beats V8 on 7 of 9 kernels, by up to 7.5×.

Every workload, including the ones we lose, is in [`benchmarks/`](benchmarks/).

## Tested like a sandbox should be

BloodJS uses Blood's `pkg/verify` to test the engine itself:

- **Model checking:** every state of a concurrent `Promise.all` model is explored and checked against the real sandbox, including garbage collection and snapshot round-trips.
- **Fuzzing:** the parser, compiler, VM, RegExp engine, and bytecode and snapshot loaders are fuzzed for crashes (`blood test --fuzz`).
- **Contracts:** `requires`/`ensures` clauses guard the NaN-boxed value representation, so a number can't be mistaken for an object handle.
- **Allocation budgets:** `@budget(max_heap_allocs: 0)` traps on any heap allocation in steady-state hot paths.
- **Mutation testing:** a deliberately broken sandbox mutant must be caught, or the suite fails.

## Language support

BloodJS covers the modern JavaScript that scripts and agents commonly use, including `async`/`await`, destructuring, spread, template literals, optional chaining, `Map`/`Set` iteration, `class`/`extends`/`super`, typed arrays, and a RegExp engine bounded by the step limit.

Not supported yet: generators, `for await`, class getters/setters, private class fields, labels, `BigInt`, `Symbol`, `Proxy`, `WeakMap`, `Promise.any`, and RegExp lookaround and named groups. `eval`, `Function`, and `import()` are not available.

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

Compile a numeric kernel ahead of time:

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

Build the JIT and run its benchmarks:

```sh
blood build bloodjs_jit.main --opt 3 --lto thin -o ./bloodjs-jit
./bloodjs-jit
```

## Repository

- **Root `.blood` files:** the VM, compiler, sandbox, snapshots, and AOT compiler
- **[`jit/`](jit/):** ARM64 and NEON JIT
- **[`wasm/`](wasm/):** WebAssembly build
- **[`packages/bloodjs/`](packages/bloodjs/):** npm package
- **[`cf-worker/`](cf-worker/):** Cloudflare Workers example and benchmarks
- **[`benchmarks/`](benchmarks/):** workloads and full results

## License

[MIT](LICENSE)

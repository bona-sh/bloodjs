<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**A JavaScript runtime you can confine, pause, and resume, with an optional AOT compiler and ARM64 JIT for numeric kernels.**

BloodJS runs untrusted JavaScript with no ambient access: no filesystem, network, process, or timers. Scripts can only call the functions you hand them. A script waiting on one of those calls can be saved to a few kilobytes and resumed later, in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C. (The optional JIT needs a small C shim for executable memory.) Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs       # Confined VM + snapshots (universal Wasm)
npm install bloodjs-jit   # Optional ARM64 + NEON JIT (macOS arm64 only for now)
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

Snapshots use `BJSS`, a compact binary format that is checksummed and structurally verified on load. A small paused script takes about 5 KB. A snapshot only loads in a build that uses the same format version, so finish or discard paused scripts before you upgrade. The checksum catches corruption, not tampering, so sign snapshots that cross a trust boundary.

## Built for game engines: VM, AOT, and JIT

BloodJS was first built to script a game engine. It has three ways to run code:

| Tier | Use it for | How it works |
|---|---|---|
| **VM** *(default)* | Untrusted scripts, AI agents, plugins, general JS | Register VM with step and memory limits, `async`/`await`, and snapshots. It generates no machine code, so it also works where that's forbidden. |
| **AOT** (`--aot`) | Shipping your own numeric kernels, including on iOS and Wasm | Turns a numeric JS module into Blood source, which you compile into your app with the Blood toolchain. Nothing is compiled at run time. |
| **JIT** (`bloodjs-jit`) | Hot reload of your own numeric kernels on ARM64 | Emits ARM64 + NEON code in 12–110 µs per kernel. Code it can't compile runs in the VM instead, and the result tells you which one ran. |

**AOT and JIT kernels don't give exactly the same numbers as JavaScript.** They compute in 32-bit floats, so results can differ by rounding, and in a chaotic simulation that adds up. Use the VM when you need exact results. The exception is the JIT's function mode (`compileAndRunFn`), which is exact or falls back to the VM.

**`--aot` only suits simple loops over entities.** It doesn't check that your code fits, and code outside that pattern can compile to something with a different meaning. Known cases are integers beyond 32 bits, loops with a constant bound that don't count entities, a variable that shadows another in an inner block, a value carried from one iteration to the next, `&&`/`||` used for their value, and `Math.atan2` given NaN or -0. Compare each kernel with the VM before you ship it.

**Use only trusted code with AOT and the JIT.** Array accesses are bounds-checked, but compiled code has no step or memory limit, so an endless loop won't stop.

## Benchmarks

Measured on one Apple Silicon Mac, using 19 small workloads written for this project. [`benchmarks/`](benchmarks/) has every row, the scripts to reproduce them, and corrections to numbers we published earlier.

**VM against other interpreters.** All engines run the same file and produce identical results:

| | Geomean | Rows won |
|---|---:|---:|
| vs QuickJS-NG 0.18 | **2.0× faster** | 19/19 |
| vs Hermes 0.12 (`-O`) | **1.4× faster** | 16/19 |
| vs JSC with its JIT off | **2.1× faster** | 18/19 |

**Numeric kernels against engines with a JIT.** BloodJS computes these in 32-bit floats, which is part of why it's faster:

| | vs Node V8 | vs Bun JSC |
|---|---:|---:|
| `bloodjs-jit`, 17 kernels | **6.1×** (15/17 won) | **4.7×** (15/17 won) |
| `--aot` native, 9 kernels | **7.2×** (9/9 won) | **5.8×** (9/9 won) |
| `--aot` in Wasm, 9 kernels | **5.8×** (9/9 won) | not measured |

V8 and JSC with their JITs on are much faster than the BloodJS VM. V8 is 2.5–33× faster on these workloads, except the JSON round trip, where BloodJS wins.

**Sandbox:**

| | BloodJS | QuickJS |
|---|---:|---:|
| Fresh sandbox + one async host call (Wasm, on Node) | 0.11 ms | 0.43 ms |
| Cold start of the native binary | 1.6 ms | 2.0 ms |
| Pause → save → restore → resume (native) | 38 µs | not built in |

## Tested like a sandbox should be

BloodJS uses Blood's `pkg/verify` plus differential ECMA-262 conformance testing:

- **Model checking:** every state of a concurrent `Promise.all` model is explored and checked against the real sandbox, including garbage collection and snapshot round-trips.
- **Fuzzing:** the parser, compiler, RegExp engine, and bytecode and snapshot loaders are fuzzed for crashes (`blood test --fuzz`). The VM also runs a fixed set of randomly generated programs on every test run.
- **Contracts:** `requires`/`ensures` clauses guard the NaN-boxed value representation, so a number can't be mistaken for an object handle.
- **Allocation budgets:** `@budget(max_heap_allocs: 0)` traps on any heap allocation in steady-state hot paths.
- **Mutation testing:** a deliberately broken sandbox mutant must be caught, or the suite fails.
- **Conformance against Node:** [`conformance/`](conformance/) runs 1,123 snippets in BloodJS and Node and compares the results. BloodJS passes **1,066 (94.9%)**. The 57 failures are listed in [`baseline.json`](conformance/baseline.json), and almost all are missing features. This is our own suite, not the official test262.

These run in the Blood test suite and the conformance runner. The CI workflows are set up for Linux x64, Linux arm64, and macOS arm64, but haven't completed a run yet. The published results come from running the same steps by hand on macOS arm64 and Linux arm64. Linux x64 is untested for this release.

## Language support

BloodJS runs the commonly used parts of strict-mode **ES5.1 and ES2015–ES2020**: classes, closures, destructuring, spread, template literals, `async`/`await`, `Promise.{all,race,allSettled}`, optional chaining, `??`, `Map`, `Set`, `JSON`, `Date`, and typed arrays (`Float32Array`, `Float64Array`, `Int32Array`, `Uint32Array`, `Uint16Array`, `Uint8Array`). RegExp has lookahead, lookbehind, named groups, and backreferences, and matching counts towards the step limit, so a bad pattern can't hang the host.

**Not supported.** Using one of these gives an error:

- **Syntax:** generators, `for await`, labels, tagged templates, private class fields, computed class field names, `new.target`, `BigInt` literals
- **Globals:** `Symbol`, `Proxy`, `Reflect`, `Intl`, `WeakMap`, `WeakSet`, `WeakRef`, `AggregateError`, `ArrayBuffer`, `DataView`, `Int8Array`, `Int16Array`, `Uint8ClampedArray`, `structuredClone`, `queueMicrotask`, `atob`/`btoa`, `escape`/`unescape`, and wrapper objects such as `new Number(1)`
- **Methods:** `Promise.any`, `Object.defineProperty`/`defineProperties`, `Object.getOwnPropertyDescriptor`, `Object.seal`/`preventExtensions`/`isSealed`/`isExtensible`, `Object.groupBy`, `subarray`, `from` on typed arrays, `toSorted`, `with`, `localeCompare`, `normalize`, `toLocaleString`, `toLocaleLowerCase`/`toLocaleUpperCase`
- **RegExp:** `\p{…}`, the `d` and `v` flags, and `replace` with `g` and `y` together
- **Left out for safety:** `eval`, `Function`, `import()`

This list covers what we know about. Anything else added after ES2020 is probably missing too.

**Works differently from Node:**

- All code is strict: assigning to an undeclared name throws, and `this` is `undefined` in a plain call.
- `return` is allowed at the top level. Without it, a script's result is its last expression statement. A value inside `if`, `try`, or a loop doesn't count.
- `keys()`, `values()`, and `entries()` on arrays, Maps, and Sets return arrays, so there's no `.next()`.
- Splitting an emoji by index (`"😀"[0]`) doesn't give the same half-character.
- `delete arr[i]` leaves `undefined`, not a hole.
- A stack overflow ends the script and can't be caught. Calls can nest up to 128 deep, so deep recursion needs a loop instead.
- Objects used as large dictionaries are slow and use a lot of memory. One object with more than about 4,000 different keys runs out of memory at the default 32 MB. Use `Map`, or raise the limit. This applies to large JSON objects too.
- A RegExp group can repeat about 300 to 500 times in one match (`(?:a|b)*`), and then the script ends with a stack overflow. Repeating a single character or class (`[ab]*`) has no such limit.
- Case-insensitive RegExp (`/i`) only folds ASCII letters unless you add the `u` flag.
- `valueOf` is ignored by bitwise operators, `Math` functions, and typed array constructors.
- A derived class constructor that forgets `super()` doesn't throw.
- `for…in` still visits a key deleted during the loop.
- Promise callbacks can run in a slightly different order when a promise resolves to another promise.

## Limits

- **`maxSteps`** counts VM instructions, plus built-in work (string, array, JSON, and RegExp operations) roughly by how much data it touches. It bounds the work, not the time. A script written to be slow can run for several seconds within the default 10 million steps, so set `timeoutMs` too when you need a time limit.
- **`maxMemoryBytes`** limits the script's own data. The Wasm memory behind it can grow to 3–4 times that.
- **`timeoutMs`** runs the script in a Worker. On Bun, your call returns on time, but Bun can't stop Wasm that's already running, so the Worker keeps going until it reaches `maxSteps`. Always keep `maxSteps` finite.

## Build from source

Requires the [Blood toolchain](https://github.com/anomalyco/blood) `v0.0.19`.

```sh
blood pkg fetch   # once, in a fresh clone
blood check && blood test
blood build bloodjs.main --opt 3 --lto thin -o ./bloodjs

# Run code in the confined VM
./bloodjs -e '[1, 2, 3].map(n => n * 2).join(",")'
./bloodjs --async -e 'return await Promise.all([1, 2])'
./bloodjs --max-steps 1000 -e 'while (true) {}'   # StepBudgetExceeded
```

Build the Wasm module for the npm package. The linker script gives it the 8 MB stack that deeply nested programs need:

```sh
export BLOOD_WASM_LD="$PWD/wasm/wasm-ld.sh"   # needs wasm-ld from LLVM
cd wasm && blood build bloodjs_wasm --target wasm32-unknown-unknown --emit cdylib --opt 3 -o ../packages/bloodjs/dist/bloodjs.wasm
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

The output is Blood source. Add it to a Blood package, call `aot_step` from a function you `@export`, and build it for any target Blood supports. We've built it for macOS, iOS, Linux x64, and Wasm.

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
- **[`conformance/`](conformance/):** conformance suite, compared against Node
- **[`cf-worker/`](cf-worker/):** Cloudflare Workers example and benchmarks
- **[`benchmarks/`](benchmarks/):** workloads and full results

## License

[MIT](LICENSE)

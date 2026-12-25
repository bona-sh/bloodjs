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

Snapshots use `BJSS`, a compact binary format that is checksummed and structurally verified on load. A small paused script takes about 6 KB. A snapshot only loads in a build that uses the same format version, so finish or discard paused scripts before you upgrade. The checksum catches corruption, not tampering, so sign snapshots that cross a trust boundary.

## Built for game engines: VM, AOT, and JIT

BloodJS was first built to script a game engine. It has three ways to run code:

| Tier | Use it for | How it works |
|---|---|---|
| **VM** *(default)* | Untrusted scripts, AI agents, plugins, general JS | Register VM with step and memory limits, `async`/`await`, and snapshots. It generates no machine code, so it also works where that's forbidden. |
| **AOT** (`--aot`) | Shipping your own numeric kernels, including on iOS and Wasm | Turns a numeric JS module into Blood source, which you compile into your app with the Blood toolchain. Nothing is compiled at run time. |
| **JIT** (`bloodjs-jit`) | Hot reload of your own numeric kernels on ARM64 | Emits machine code in about 0.04 to 1 ms per kernel, with no compiler installed. Code it can't compile runs in the VM instead, and the result tells you which one ran. |

`--aot` is part of the native `bloodjs` command, which you [download](https://github.com/julionav/bloodjs/releases) or [build from source](#build-from-source). It isn't in the npm packages.

AOT and the JIT both run loops whose iterations don't depend on each other four at a time, in 64-bit floats.

**`--aot` gives the VM's results bit for bit, or refuses to compile.** It accepts numbers, booleans, typed arrays, config objects, functions, and ordinary control flow. Anything else (strings, closures over changing variables, recursion, dynamic arrays, `Math.random`) is a compile error that says what to change. Random programs and a fixed set are checked against both the VM and Node ([`conformance/aot/`](conformance/aot/)).

**The JIT gives the VM's results bit for bit too, or runs the code in the VM.** It is checked against the VM with the same programs.

**Where the JIT runs:**

| Platform | npm package | Tested |
|---|---|---|
| macOS arm64 | `bloodjs-jit` | Yes |
| Linux arm64 | None yet, [download](https://github.com/julionav/bloodjs/releases) or build from source | In an emulator only |
| Linux x86-64 with AVX2, BMI2, and FMA | None yet, [download](https://github.com/julionav/bloodjs/releases) or build from source | Yes |

**`Math.sin` and similar functions can differ from Node's in the last digit.** BloodJS has its own implementation of them. The VM, `--aot`, and the JIT all give the same result.

**Use only trusted code with AOT and the JIT.** Array accesses are bounds-checked, but compiled code has no step or memory limit, so an endless loop hangs your program, just as it would in Node.

## Benchmarks

Measured on a rented Linux x86-64 machine (4 cores of an AMD EPYC 9355P) with `bloodjs` 0.4.0 and `bloodjs-jit` 0.3.0, using 19 small workloads written for this project. We haven't measured these versions on a Mac yet. [`benchmarks/`](benchmarks/) has every row, the scripts to reproduce them, and corrections to numbers we published earlier.

**VM against other interpreters.** All engines run the same file and produce identical results:

| | Geomean | Rows won |
|---|---:|---:|
| vs QuickJS-NG 0.18 | **1.7× faster** | 17/19 |
| vs Hermes (`-O`) | **1.15× faster** | 13/19 |

**Numeric kernels against engines with a JIT.** `--aot` and the JIT give the same results as V8 on these kernels, bit for bit:

| | vs Node V8 | vs Bun JSC |
|---|---:|---:|
| `--aot` native, 9 kernels | **3.7×** (9/9 won) | **3.1×** (9/9 won) |
| `--aot` in Wasm, 9 kernels | **2.5×** (9/9 won) | not measured |
| `bloodjs-jit`, 17 kernels | **2.8×** (15/17 won) | **2.2×** (14/17 won) |

V8 and JSC with their JITs on are much faster than the BloodJS VM. V8 is 2.8–36× faster on these workloads, except the JSON round trip, where BloodJS wins.

**Sandbox:**

| | BloodJS | QuickJS |
|---|---:|---:|
| Fresh sandbox + one async host call (Wasm, on Node) | 0.20 ms | 0.67 ms |
| Cold start of the native binary | 2.1 ms | 2.3 ms |
| Pause → save → restore → resume (native) | 50 µs | not built in |

## Tested like a sandbox should be

BloodJS uses Blood's `pkg/verify` plus differential ECMA-262 conformance testing:

- **Model checking:** every state of a concurrent `Promise.all` model is explored and checked against the real sandbox, including garbage collection and snapshot round-trips.
- **Fuzzing:** the parser, compiler, RegExp engine, and bytecode and snapshot loaders are fuzzed for crashes (`blood test --fuzz`). The VM also runs a fixed set of randomly generated programs on every test run.
- **Contracts:** `requires`/`ensures` clauses guard the NaN-boxed value representation, so a number can't be mistaken for an object handle.
- **Allocation budgets:** `@budget(max_heap_allocs: 0)` traps on any heap allocation in steady-state hot paths.
- **Mutation testing:** a deliberately broken sandbox mutant must be caught, or the suite fails.
- **AOT against the VM and Node:** 354 fixed programs and thousands of random ones must give the same results bit for bit, natively and as Wasm. Another 139 programs must be refused by the compiler.
- **JIT against the VM:** the same programs, and modules that call the `Math` functions on hard inputs, must give the same results bit for bit.
- **Endless loops:** 18 programs that never finish must hang when compiled too, because an optimizer that drops such a loop returns a result JavaScript never gives.
- **Conformance against Node:** [`conformance/`](conformance/) runs 2,021 snippets in BloodJS and Node and compares the results. BloodJS passes **1,948 (96.4%)**. The 73 failures are listed in [`baseline.json`](conformance/baseline.json), and nearly all are the missing features and differences described below. This is our own suite, not the official test262.

These run in the Blood test suite, the conformance runner, and the scripts in [`conformance/aot/`](conformance/README.md). The CI workflows are set up for Linux x64, Linux arm64, and macOS arm64, but haven't completed a run yet. The results here come from running the same steps by hand on macOS arm64 and Linux x64.

## Language support

BloodJS runs the commonly used parts of strict-mode **ES5.1 and ES2015–ES2020**: classes, closures, destructuring, spread, template literals, `async`/`await`, `Promise.{all,race,allSettled}`, optional chaining, `??`, `Map`, `Set`, `JSON`, `Date`, and typed arrays (`Float32Array`, `Float64Array`, `Int32Array`, `Uint32Array`, `Uint16Array`, `Uint8Array`). RegExp has lookahead, lookbehind, named groups, and backreferences, and matching counts towards the step limit, so a bad pattern can't hang the host.

**Not supported.** Using one of these gives an error:

- **Syntax:** generators, `for await`, labels, tagged templates, private class fields, computed class field names, `new.target`, `BigInt` literals, `extends` followed by anything but a name, and classes that extend a built-in other than the error types
- **Globals:** `Symbol`, `Proxy`, `Reflect`, `Intl`, `WeakMap`, `WeakSet`, `WeakRef`, `AggregateError`, `EvalError`, `ArrayBuffer`, `DataView`, `Int8Array`, `Int16Array`, `Uint8ClampedArray`, `structuredClone`, `queueMicrotask`, `atob`/`btoa`, `escape`/`unescape`, and wrapper objects such as `new Number(1)`
- **Methods:** `Promise.any`, `Object.defineProperty`/`defineProperties`, `Object.getOwnPropertyDescriptor`, `Object.seal`/`preventExtensions`/`isSealed`/`isExtensible`, `Object.groupBy`, `subarray`, `from` on typed arrays, `toSorted`, `with`, `localeCompare`, `normalize`, `toLocaleString`, `toLocaleLowerCase`/`toLocaleUpperCase`
- **RegExp:** `\p{…}`, the `d` and `v` flags, and setting your own properties on a RegExp
- **Left out for safety:** `eval`, `Function`, `import()`

This list covers what we know about. Anything else added after ES2020 is probably missing too.

**Works differently from Node:**

- All code is strict: assigning to an undeclared name throws, and `this` is `undefined` in a plain call.
- `return` is allowed at the top level. Without it, a script's result is its last expression statement. A value inside `if`, `try`, or a loop doesn't count.
- `keys()`, `values()`, and `entries()` on arrays, Maps, and Sets return arrays, so there's no `.next()`.
- Splitting an emoji by index (`"😀"[0]`) doesn't give the same half-character. Half of a surrogate pair on its own (`"\ud83d"`) is stored as U+FFFD, so two halves can't be joined back.
- Arrays never have holes: `delete arr[i]`, `new Array(3)`, `[1, , 3]`, and raising `length` all leave `undefined`, which `forEach` and the like then visit.
- A stack overflow ends the script and can't be caught. Calls can nest up to 128 deep, so deep recursion needs a loop instead.
- Objects used as large dictionaries are slow and use a lot of memory. One object with more than about 4,000 different keys runs out of memory at the default 32 MB. Use `Map`, or raise the limit. This applies to large JSON objects too.
- Without the `u` flag, a RegExp still treats an emoji as one character: `.` matches all of it, and `[\uD800-\uDFFF]` matches nothing.
- `lastIndex` of a RegExp is a whole number: `re.lastIndex = -1` reads back as `0`.
- The state of a RegExp match counts towards the memory limit, about 300 bytes for each repeat of a group (`(?:a|b)*`). Repeating a single character or class (`[ab]*`) takes none. Groups can nest up to 255 deep.
- `JSON.parse` and `JSON.stringify` throw a `RangeError` for data nested more than 500 deep, and so does making a prototype chain longer than 1,000 objects.
- Typed arrays only hold numbers: a named property such as `samples.rate = 44100` throws a `TypeError`.
- `valueOf` is ignored by bitwise operators, `Math` functions, `String.fromCharCode`, and typed array constructors.
- Letters outside ASCII in identifiers work for Latin, Greek, Cyrillic, Armenian, Hebrew, Arabic, Chinese, Japanese, and Korean. Other scripts and `\u` escapes in identifiers are refused.
- Very large functions are refused with an error. The limits are about 240 local variables, call arguments, `else if` branches, or operands in one expression, 120 chained method calls or `? :`, 40 to 60 nested parentheses, and ten `finally` blocks nested in each other.
- `for…in` still visits a key deleted during the loop, including an index cut off by shortening the array.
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
export BLOOD_WASM_LD="$PWD/wasm/wasm-ld.sh"   # needs Clang and wasm-ld 20 or later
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

Build the JIT for your machine and run its benchmarks:

```sh
cd jit && blood build bloodjs_jit.main --opt 3 --lto thin -o ../bloodjs-jit
../bloodjs-jit
```

## Repository

- **Root `.blood` files:** the VM, compiler, sandbox, snapshots, RegExp engine, and AOT compiler
- **[`jit/`](jit/):** the JIT, for ARM64 (NEON) and x86-64 (AVX2)
- **[`wasm/`](wasm/):** WebAssembly build (zero imports)
- **[`packages/bloodjs/`](packages/bloodjs/):** universal npm package (`bloodjs`)
- **[`packages/bloodjs-jit/`](packages/bloodjs-jit/):** native JIT npm package (`bloodjs-jit`)
- **[`conformance/`](conformance/):** conformance suite, compared against Node
- **[`cf-worker/`](cf-worker/):** Cloudflare Workers example and benchmarks
- **[`benchmarks/`](benchmarks/):** workloads and full results

## License

[MIT](LICENSE)

<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**A fast, embeddable JavaScript engine — an alternative to V8 and QuickJS with a resumable sandbox, a native JIT for ARM64 and x86-64, and an ahead-of-time compiler.**

BloodJS passes **99.5% of Test262** (filtered; **94.5%** language & built-ins, **87.9%** all 50,572 files) — ahead of QuickJS-NG on all three sets. On average it is faster than QuickJS-NG in interpreter mode and faster than V8 with its native JIT:

| Tier | Baseline | Result (Linux x86-64, 28 ordinary programs) |
|---|---|---|
| **JIT** (native, 20 / 1,000 warmups) | V8 15.8 (`d8`) | **1.46–1.60× faster** (`0.63–0.69×`, 20–21/28 won) / **1.38–1.48× faster** (`0.67–0.73×`, 18–19/28 won) on average; slowest `linked_list`, up to `2.8×` |
| **AOT** (`--aot-program`, fresh / warm) | V8 15.8 (`d8`) | **8.53× faster** (`0.12×`, 28/28 fresh) / **2.78× faster** (`0.36×`, 27/27 warm) |
| **AOT** (`--aot-program`, fresh process) | Static Hermes | **4.86× faster** (`0.21×`, 28/28 won, start to exit) |
| **VM** (`--jitless`, no JIT) | QuickJS-NG 0.19 | **1.68–1.84× faster** on average (24–26/28 ordinary) · **4.77× faster** (19/19 game workloads) |
| **Test262** | QuickJS-NG 0.18 | **99.5%** filtered / **94.5%** core / **87.9%** all (ahead on all 3) |

See [Benchmarks](#benchmarks) and [Compared with QuickJS and Psychoscript](#compared-with-quickjs-and-psychoscript) for methodology, caveats, and full tables.

The default sandbox gives scripts JavaScript built-ins and the functions you register. Your application controls access to files, the network, timers and other host services. When a script waits for a host call, you can save its state and resume it in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C. The native command links a small C shim for executable memory. Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs       # Confined VM + snapshots (universal Wasm)
npm install bloodjs-jit   # Optional native JIT (macOS arm64 and Linux x86-64)
```

> **Upgrading:** Check [snapshot compatibility](#pause-here-resume-anywhere) before upgrading a deployment with paused scripts.

## Quick start

Your application imports `Runtime` from npm. The JavaScript string passed to `execute` runs as a separate sandbox script. It can call `tools.getUser` and `tools.getOrders` because the application registers them below.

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

If a script leaves a rejected promise that nobody handles, such as an error in `tools.getUser("u_1").then(…)`, the result has its error in `unhandledRejections`. It does not change `ok`.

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

Snapshots use `BJSS`, a compact binary format that is checksummed and structurally verified on load. A small paused script takes about 7 KiB. A snapshot only loads in a build that uses the same format version, so finish or discard paused scripts before you upgrade. A snapshot cannot be taken after a `vm` context was made. The checksum catches corruption, not tampering, so sign snapshots that cross a trust boundary.

## For agentic engineering

Models are good at writing code, so give your agent one tool that runs it. One script can call many of your functions, filter what they return, and hand back only the answer. The rest never reaches the model's context.

```ts
import { Runtime } from "bloodjs";

const runtime = Runtime.make({
  maxSteps: 10_000_000,
  timeoutMs: 30_000,
  globals: {
    // Everything the script can reach. Keys and tokens stay on your side.
    github: {
      issues: async (label: string) => listIssues(label),
      comments: async (issue: number) => listComments(issue),
    },
  },
});

// The one tool you give the model
async function runCode({ code }: { code: string }) {
  const r = await runtime.execute(code);
  return JSON.stringify(r.ok ? { value: r.value, logs: r.logs } : { error: r.error, logs: r.logs });
}
```

The model then writes something like this:

```js
const issues = await github.issues("bug");
const counts = await Promise.all(
  issues.map(async (i) => ({ title: i.title, comments: (await github.comments(i.id)).length }))
);
return counts.sort((a, b) => b.comments - a.comments).slice(0, 3);
```

- **Bound the work:** set [step and memory limits](#limits) for the script. Enforce separate limits on the host functions it calls.
- **Errors the model can fix:** they name the problem, such as `SyntaxError (1:11): unexpected token in expression` or `ReferenceError: fetch is not defined`. Send them back and let it try again.
- **Wait for a person:** when a script asks for approval, [save it](#pause-here-resume-anywhere) in your database and stop the process. The answer can come days later, on another machine.
- **Repeatable:** with `determinism: { nowMs, seed }` and the same answers to its calls in the same order, a script gives the same result again. Use it to replay a failure or test an agent.
- **Cheap to start:** a fresh sandbox with one host call takes about 0.2 to 0.3 ms on Node, so every attempt can have its own. With `timeoutMs` it runs in a Worker, which adds 10 to 35 ms.

Ask the model for a JavaScript script that uses the registered functions. The npm sandbox provides no module loader. Validate arguments in each host function and require approval for irreversible actions.

## For games

BloodJS was first built to script a game engine. Your engine draws, and the scripts move the world. From a [Blood program](#embed-it-in-a-blood-program), `GameHost` runs them once a frame over memory that both sides share:

```js
// game.js: each entity has 12 floats, for position, rotation, scale, and velocity
export const systems = [{
  name: "gravity",
  run(ctx) {
    const t = ctx.transforms;
    for (let i = 0; i < t.length; i += 12) {
      t[i + 10] -= 9.8 * ctx.dt;
      t[i + 1] = Math.max(0, t[i + 1] + t[i + 10] * ctx.dt);
    }
  },
}];
```

```blood
let game: bloodjs.GameHost = bloodjs.GameHost.new(1_000)
game.vm.step_budget = 1_000_000   // a mod that hangs ends its own step, not your game
let _ = game.load_module("game.js", source)?

// Each frame: run the scripts, then draw from their numbers
game.step(1.0 / 60.0)?
let transforms: [f32] = game.vm.f32_arrays[game.transforms_ta_id.to_u64()]

// The file changed. The new code starts with fresh variables but the same world. If it fails to load, the old code stays.
let _ = game.hot_reload_module("game.js", new_source)?

// Save the whole game, with the scripts' own variables, and go on from there later
let save: Vec<u8> = game.to_bytes()?
game.restore_from_bytes(save)?
```

- **Mods from strangers:** they reach only what your game gives them, with a limit on steps and memory.
- **The same on every machine:** the VM has its own `Math` functions. In our test, all of them and a small simulation gave the same bits on macOS arm64, Linux x86-64, and Wasm. This helps with replays and lockstep multiplayer.
- **Where JITs are forbidden:** the VM makes no machine code at run time, and `--aot` compiles your hot loops into the app before it ships.
- **Fast enough for a frame:** at 60 frames a second you have 16.7 ms. The VM alone, without the JIT or `--aot`, takes:

| One frame, on Linux x86-64 (`63105cc8`) | BloodJS VM | QuickJS-NG 0.19 |
|---|---:|---:|
| A [whole game tick](benchmarks/game_tick.js): 150 walkers with AI, shots, a spatial grid, events, and text | **1.22 ms** | 2.05 ms |
| AI of 64 bots | **0.11 ms** | 0.33 ms |
| 5,000 particles | **0.54 ms** | 1.50 ms |
| 1,000 flocking boids | **2.74 ms** | 6.51 ms |

The slowest 1% of the game ticks took about 1.8 ms, garbage collection included. [`benchmarks/`](benchmarks/) has the rest. For loops over thousands of entities, use `--aot` or the JIT.

## VM, AOT, and JIT

The native `bloodjs` command starts scripts in the VM. On supported CPUs it automatically compiles eligible numeric loops, including nested loops with branches and calls to small arithmetic functions. It can also compile hot self-recursive integer functions. On ARM64, and on Linux x86-64 with AVX2, BMI1, BMI2, FMA and LZCNT, it compiles whole hot functions of ordinary scripts too, with objects, strings and closures, but only in runs without a step limit, so on the command line with `--unlimited`. `BLOODJS_X64_UNITS=0` in the environment turns that part off on x86-64. Use `--jitless` to keep the interpreter or `--jit-stats` to see how much code ran natively. `--jit-explain` lists, after the run, the functions and lines that took most time, and for each whether machine code ran there, why it did not or why it stopped (use it with `--unlimited`: whole-function compilation requires an unlimited step budget). `--jit-fail-guard N` is for tests: `conformance/fail_guards.mjs` uses it to send machine code back to the interpreter at every place where it can, and compares the results with `--jitless`. The npm Wasm package and the portable Blood library use the VM. AOT runs only on request.

| Tier | Use it for | How it works |
|---|---|---|
| **Native CLI** (`bloodjs`) | Scripts and files on ARM64 and x86-64 | Native code handles numeric loops over dense arrays, small arithmetic helpers with captured numbers, field updates, byte fills through typed array views, and pure integer recursion with up to four parameters. Without a step limit, also whole hot functions (on x86-64 only on Linux). |
| **VM** (`--jitless`) | Untrusted scripts, AI agents, plugins, general JS | Register VM with step and memory limits, `async`/`await`, and snapshots. It generates no machine code, so it also works where that's forbidden. |
| **AOT** (`--aot`) | Shipping your own numeric kernels, including on iOS and Wasm | Turns a numeric JS module into Blood source, which you compile into your app with the Blood toolchain. Nothing is compiled at run time. |
| **JIT** (`bloodjs-jit`) | Hot reload of your own numeric kernels on ARM64 (NEON) and x86-64 (AVX2) | Emits machine code in about 0.04 to 1 ms per kernel, with no compiler installed. Code it can't compile runs in the VM instead, and the result tells you which one ran. |

`--aot` is part of the native `bloodjs` command, which you [download](https://github.com/bona-sh/bloodjs/releases) or [build from source](#build-from-source). It isn't in the npm packages.

When a native loop reads or changes captured numbers or dense arrays, it works on a private copy. The VM checks the actual function and array layout on entry. A guard failure discards the copy and resumes in the interpreter, retaining the script's step limit. Calls through getters, holes in arrays, and unsupported operations can keep a loop in the VM. The counters from `--jit-stats` distinguish successful native entries (`hits`) from iterations in loop kernels (`iterations`) and calls in recursive or inlined numeric regions (`calls`).

The same checks cover rectangular arrays of numbers and loops that build a fresh array with `push(value)`. Each row and column has its own bounds check. A writable row cannot alias another input. The JIT tracks the length and return value of each append and charges the guest for the result before committing any writes. If the bounded output buffer fills or a memory check fails, the VM reruns the loop from the original state.

The AOT and explicit kernel compilers can run independent iterations four at a time, in 64-bit floats.

**`--aot` gives the VM's results bit for bit, or refuses to compile.** It accepts numbers, booleans, typed arrays, config objects, functions, and ordinary control flow. Unsupported kernels produce a compile error. The experimental `--aot-program` command below accepts a different subset. Random programs and a fixed set are checked against both the VM and V8 ([`conformance/aot/`](conformance/aot/)).

**The JIT gives the VM's results bit for bit too, or runs the code in the VM.** It is checked against the VM with the same programs.

**Where the JIT runs:**

| Platform | npm package | Tested |
|---|---|---|
| macOS arm64 | `bloodjs-jit` | Yes |
| Linux x86-64 with AVX2, BMI1, BMI2, FMA, and LZCNT | `bloodjs-jit` | Yes |
| Linux arm64 | None yet, [download](https://github.com/bona-sh/bloodjs/releases) or build from source | In an emulator only |

**`Math.sin` and similar functions can differ from V8's in the last digit.** BloodJS has its own implementation of them. The VM, `--aot`, and the JIT all give the same result.

**Use the portable VM for untrusted code.** Explicit kernel and AOT code has no VM step or memory limit. The automatic tier guards each native region, charges the interpreter step budget and falls back on overflow. GC stress mode or `--no-fast-paths` disables automatic compilation. A deadline disables it for loops, and a step limit for whole functions. Executable pages and worker memory are host allocations outside the guest heap limit.

Native Blood embedders can wrap a script or a longer session in `bloodjs_jit.run_with_jit(mut host) { h => try h.eval_sync(name, source) }`. The root provides `std.tasks.PoolTasks` and `bloodjs_jit.JitMem`. See [the native entry point](native/main.blood) and its [dependency declaration](native/package.blood). Each scope owns a bounded code cache. Its worker receives numbers and operations, never VM pointers. The host retains `vm.jit_stats` when the scope ends. Snapshots contain neither the executable mappings nor their counters.

## Benchmarks

### AOT coverage and speed

At `63105cc8` on Linux x86-64 (4-core AMD EPYC), `--aot-program --fresh-node` compiled **28/28** unchanged [ordinary programs](benchmarks/general.js) to native executables matching standalone `d8` 15.8.62 and Node byte for byte:

- **vs. V8 15.8 (`d8` 15.8.62), fresh process start-to-exit** (7 rotating paired rounds, 14 samples/engine/program): BloodJS AOT took **0.12×** the time (**8.53× faster**, winning **28/28**, range `5.41×`–`12.63×`; `0.66–1.82 ms` vs. `6.95–13.49 ms`).
- **vs. V8 15.8 (`d8` 15.8.62), warm steady-state** (`--fresh-node-timed`, 100 warmups + 200 timed calls, 7 rotating paired rounds): BloodJS AOT took **0.36×** the time (**2.78× faster**, winning **27/27** excluding `destructure_spread`, which LLVM constant-folds to `0.2 ns/call`; **0.37×** / **2.68× faster** with `destructure_spread` capped at `1×`; closest: `mandelbrot` `0.94×`, `levenshtein` `0.90×`, `quicksort_ints` `0.85×`).
- **vs. Static Hermes `01b15c6`** (Release, JIT off, fresh process start-to-exit, 9 rotating paired rounds at `02c1b4c`): BloodJS AOT took **0.21×** the time (**4.86× faster**, winning **28/28**).

Separate whole-library probes remain **0/3** (Acorn and Marked clear the size gate; TypeScript stays refused at the size gate).

### 28 ordinary programs vs. V8 15.8 and QuickJS-NG 0.19

The JIT and VM rows are from 31 December 2026 (`79a099dc`, Linux x86-64), each with the machine to itself. Both were timed on two machines, 4 cores of an AMD EPYC and an Intel Core i9-13980HX, and the ranges span the two. In the runs on the i9, every JIT result matched V8’s and every VM and QuickJS-NG result Node’s. JIT ratios below 1 mean less time than standalone `d8` 15.8.62.

| BloodJS tier | Baseline | Geometric mean | Programs won | Notes |
|---|---|---:|---:|---|
| **AOT** (`--aot-program`, fresh process) | V8 15.8 (`d8`) | **0.12×** (**8.53× faster**) | **28 / 28** | 7 rotating paired rounds (`63105cc8`, start to exit; `0.66–1.82 ms` vs. `6.95–13.49 ms`) |
| **AOT** (`--aot-program`, warm steady-state) | V8 15.8 (`d8`) | **0.36×** (**2.78× faster**) | **27 / 27** | 7 rotating paired rounds (`63105cc8`, 100 warmups + 200 calls, excl. constant-folded `destructure_spread`; **0.37×** if capped at 1×) |
| **JIT** (units on, 20 warmups) | V8 15.8 (`d8`) | **0.63–0.69×** (**1.46–1.60× faster**) | **20–21 / 28** | EPYC 0.63× (6 rounds), i9 0.69× (7 noisier rounds, `0.62–0.80×`); **0.72–0.77×** if `destructure_spread` is capped at 1×. Slowest on the EPYC: `linked_list` 2.4×, `expression_parser` 1.4–1.6×; on the i9: `linked_list` 2.8×, `mandelbrot` 1.5× |
| **JIT** (units on, 1,000 warmups) | V8 15.8 (`d8`) | **0.67–0.73×** (**1.38–1.48× faster**) | **18–19 / 28** | EPYC 0.67× (6 rounds), i9 0.73× (5 rounds, `0.73–0.77×`); **0.77–0.83×** if `destructure_spread` is capped at 1×. On the EPYC 27 of 28 at or below 1.5×, only `linked_list` (2.8×) above; on the i9 also `binary_trees` (2.4×, `linked_list` 2.1×) |
| **VM** (`--jitless`, no JIT) | QuickJS-NG 0.19.0 | **1.68–1.84× faster** | **24–26 / 28** | Fastest of 5 runs on the i9 (1.68×, 26 won) and of 9 on the EPYC (the same build twice: 1.79× and 1.84×, 24 and 26 won). Behind or level: `spectral_norm` (0.84–0.96×), `object_dictionary` (0.92–1.00×) and `classes_and_methods` (0.79–1.04×) |

- **Caveats for the JIT:** whole-function compilation is on by default on ARM64 and Linux x86-64 (AVX2/BMI1/BMI2/FMA/LZCNT), but only without a step budget (`--unlimited` on the CLI). The timings here do not cover step-limited runs. `linked_list` takes 2.1 to 2.8× of V8 15.8’s time. Single programs vary by up to 1.7× between two runs of the same build at 20 warmups, so read the averages. `destructure_spread` (0.02–0.04×) is no measure of object speed: the JIT proves its temporary objects unnecessary and leaves them out. When they have to exist, V8 is faster (86 against 120 µs a call, i9, 1,000 warmups).
- **VM startup:** deferred compilation for plain and arrow functions in uncached scripts cut jitless startup time by **24.5%** on Vue (13.1 → 9.9 ms) and **25.7%** on ReactDOM (13.6 → 10.1 ms) on Linux x86-64 (`e833e50`, 60 paired rounds).

### Game workloads

Measured on Linux x86-64 (4 AMD EPYC cores, `63105cc8`, 6 passes) on 19 small game and numeric workloads written for this project, comparing the portable VM (`--jitless`, no JIT) against other embeddable interpreters (all engines run the same file and produce identical results):

| | Geomean | Rows won |
|---|---:|---:|
| vs QuickJS-NG 0.19.0 | **4.77× faster** | 19/19 |
| vs Hermes (`-O`, v0.13.0) | **3.14× faster** | 19/19 |

## Compared with QuickJS and Psychoscript

[QuickJS](https://github.com/quickjs-ng/quickjs) is the usual choice for a small C JavaScript engine that you embed. [Psychoscript](https://github.com/anomalyco/psychoscript) is a confined, resumable JavaScript bytecode VM written in TypeScript for AI agent tool calling.

BloodJS offers snapshots, a native JIT, ahead-of-time compilation, and higher Test262 coverage in the run below. QuickJS-NG has a smaller native and Wasm binary. Psychoscript runs entirely in JavaScript and started a fresh sandbox faster in our host-call benchmark.

### vs. QuickJS-NG

Measured on Linux x86-64 machines (4 AMD EPYC cores) unless a row says otherwise — the 28 ordinary programs on 31 December 2026 (`79a099dc`, also on an Intel Core i9-13980HX), and the remaining rows on 30 December 2026 (`63105cc8`, `bloodjs` 0.7.1) against QuickJS-NG 0.19.0 and QuickJS-WASI 3.12.0. [`benchmarks/`](benchmarks/) has the rows and the scripts:

| | BloodJS | QuickJS-NG |
|---|---:|---:|
| Speed on 19 game and number workloads, no JIT | **4.77× faster** (19/19 won) | 1× |
| Speed on 28 ordinary programs, no JIT | **1.68–1.84× faster** (24–26/28 won) | 1× |
| The same on a Mac (M4 Max, `63105cc8`) | **1.89× faster** (28/28 won) | 1× |
| Speed on [one big program](benchmarks/README.md#a-big-program) of many small functions, no JIT | **1.16× faster** | 1× |
| Cold start, whole process | 4.0 ms | **2.7 ms** |
| Fresh Wasm sandbox + one async host call, on Node | **0.31 ms** | 0.92 ms (QuickJS-WASI 3.12.0) |
| Pause → save → restore → resume | **0.13 ms**, 6.5 KB | Not built in |
| Memory of a small script, whole process (macOS arm64) | 1.93 MB | **1.28 MB** (QuickJS-NG 0.18) |
| Native command, stripped | 13.3 MB | **1.8 MB** |
| Wasm module (BloodJS 0.7.1) | 6.54 MB (2.35 MB gzipped) | **0.68 MB** (QuickJS-WASI 3.12.0) |

How much faster depends on the program. The first 19 are the ones that the engine was tuned on most. The [ordinary programs](benchmarks/README.md#ordinary-programs) are parsers, sorting, maps, classes and strings, and we have sped up slow spots in them too, so expect less on your own code. On Linux x86-64 against QuickJS-NG 0.19.0, BloodJS VM (`--jitless`) wins 24 to 26 of the 28. `spectral_norm` is slower than in QuickJS-NG (0.84–0.96×), `object_dictionary` about level (0.92–1.00×), and `classes_and_methods` changes from run to run (0.79–1.04×).

Start-up times are medians of five runs, and they depend on the machine: an empty process took 1.8 ms of the 4.0 ms cold start on this host.

| | BloodJS | QuickJS-NG |
|---|---|---|
| **Language** | [ECMAScript support](#language-support), including an embedding API for modules | ECMAScript with module support |
| **Limits** | Steps, memory, call depth, and time | Memory, stack size, and a callback that can stop the script |
| **Waiting scripts** | Can be saved to bytes and resumed on another machine | Stay in the process that started them |
| **Compiled code** | Automatic whole-function JIT (ARM64, Linux x86-64) and `--aot` / `--aot-program` | None, bytecode only |
| **Written in** | Blood | C |
| **Embed from** | [Blood](#embed-it-in-a-blood-program), JavaScript, and Wasm | C, and other languages through bindings |

| [Test262](conformance/README.md#test262) | BloodJS `0b1c51fd` | QuickJS-NG 0.18.0 |
|---|---:|---:|
| All 50,572 files run | **87.9%** (44,467) | 80.8% (40,848) |
| Language and built-ins (45,418 files) | **94.5%** (42,925) | 86.6% (39,340) |
| Language and built-ins after feature filtering (35,582 files) | **99.5%** (35,393) | 99.1% (35,276) |

Both engines used [the same Test262 revision](https://github.com/tc39/test262/tree/3bdf15a6e251c469fea90cc613486b84272785a7). The last row uses the [original feature filter](https://github.com/bona-sh/bloodjs/blob/27c6855/conformance/test262.mjs) for comparability. The expanded filter at `0b1c51fd` includes 234 additional files; BloodJS passed 35,623 of 35,816 (99.5%) with that filter.

### vs. Psychoscript

Measured on 30 December 2026 on macOS arm64 (M4 Max) under Bun 1.5.0, comparing **`bloodjs` 0.7.1** (Wasm, `63105cc8`) and the npm package **`psychoscript` 0.22.0** (pure JS/TS bytecode VM) in the same process on identical scripts:

| | BloodJS 0.7.1 (Wasm) | Psychoscript 0.22.0 |
|---|---:|---:|
| 28 ordinary programs ([`benchmarks/general.js`](benchmarks/general.js)) | **1.90× faster** (**20/28 won**) | 1× (8/28 won) |
| Fresh sandbox + 1 async host call | 0.17 ms | **0.03 ms** |
| Snapshot resume (`fromBytes` → finish), 1 `await` | **0.09 ms** | 0.78 ms |
| Snapshot resume, 10 concurrent `Promise.all` `await`s | **0.21 ms** | 1.16 ms |
| Snapshot resume, 100 objects + `Map` (~15 KB state) | **0.53 ms** | 0.89 ms |
| Snapshot resume, 500 chat msgs (~60 KB text) | **0.36 ms** | 0.81 ms |
| Snapshot resume, 100 KB `Uint8Array` + 1,000 objects | **0.66 ms** | 2.01 ms |
| Snapshot resume after discarding temporary data | **0.11 ms** | 0.45 ms |
| Snapshot size raw (gzip), 1 `await` | 6.7 KiB (3.2 KiB) | **6.1 KiB (1.6 KiB)** |
| Snapshot size raw (gzip), 10 concurrent `Promise.all` | **7.3 KiB** (3.5 KiB) | 11.3 KiB (**2.1 KiB**) |
| Snapshot size raw (gzip), 500 chat msgs (~60 KiB text) | **79.8 KiB** (8.8 KiB) | 108.1 KiB (**6.1 KiB**) |
| Snapshot size raw (gzip), after 500 KiB dead garbage | 7.9 KiB (3.4 KiB) | **6.2 KiB (1.7 KiB)** |

- **Speed:** Each program ran once to warm up and five times for measurement. The 1.90× geometric mean is sensitive to `linked_list` (about 540×). Psychoscript was faster on eight programs, including `regex_scan` and `string_build`.
- **Snapshots:** We measured 12 resumes after three warmups. BloodJS supplies saved call IDs and answers to `step()`; Psychoscript replays pending `idempotent` calls. BloodJS resumed faster in these cases. Its byte counts exclude the pending-call metadata stored alongside the snapshot. Psychoscript produced smaller gzip files in the examples above.
- **Deployment:** The `bloodjs` npm package uses Wasm. The native CLI, distributed separately, includes the JIT and AOT compiler. Psychoscript requires no Wasm binary.

## Embed it in a Blood program

Add the package. `Clock` and `Random` are for the engine, the other three for its command-line program, which comes with it:

```sh
blood pkg add github:bona-sh/bloodjs@v0.7.1 --caps Clock,Env,Fs,Random,Stdio
```

Then give a script the functions it may call, and answer the calls:

```blood
namespace demo

const SCRIPT: str = """
    const user = await tools.getUser("u_1");
    return "Hello, " + user.name;
"""

/// Run a script and answer the calls it makes to the host. Returns its result as JSON.
fn run_script(src: str) -> str fails { bloodjs.JsError } {
    let opts: bloodjs.SandboxOptions = bloodjs.SandboxOptions.default()
    opts.step_budget = 10_000_000
    opts.memory_limit = 32 * 1024 * 1024
    let host: bloodjs.SandboxHost = bloodjs.SandboxHost.new(opts)

    // Everything the script can reach outside of JavaScript is what you register here
    let tools: u32 = host.make_namespace("tools")?
    host.register_ns_async_fn(tools, "getUser", 1)?

    let _ = host.start_async("script.js", src)?
    loop {
        for call in host.take_pending_calls() {
            let id: str = host.to_json(call.args[0])?
            host.resolve_call_json(call.promise_id, "{\"id\":$id,\"name\":\"Ada\"}")?
        }
        match host.pump()? {
            .Some(.Ok(value)) => return host.to_json(value)?,
            .Some(.Err(reason)) => fail bloodjs.js_runtime_err(host.val_to_str(reason)),
            .None => {},
        }
    }
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, bloodjs.JsError } {
    std.sys.Stdio.write_out(run_script(SCRIPT)?)?   // "Hello, Ada"
}
```

A limit that is reached comes back as an error, such as `JsError.StepBudgetExceeded`. If you register more than one function, `call.fn_id` is the number you gave it (`1` above).

**Return binary data synchronously.** Register a trusted host function with `host.register_global_sync_fn("copy", 1u32)?` and bind the handler with `host.set_sync_dispatch(dispatch)`. JavaScript gets a fresh `Uint8Array` immediately.

```blood
priv fn dispatch(mut vm: bloodjs.Vm, move call: bloodjs.SyncCall) -> Result<u64, bloodjs.JsError> {
    if call.fn_id != 1u32 { return .Err(bloodjs.js_runtime_err("Unknown operation")) }
    try {
        let bytes: Vec<u8> = vm.copy_view_bytes(call.arg(vm, 0u64))?
        vm.make_uint8_array(move bytes)?
    }
}
```

`copy_view_bytes` accepts an `ArrayBuffer`, a typed array or a `DataView`. It copies the visible range as raw bytes, including the offset of a subarray. A DataView from an older snapshot without private bounds is rejected. The host owns the copy. Both calls check step and memory limits. The VM roots arguments until the handler returns. Pin values you plan to keep. A restored sandbox has no handler, so check its registrations before binding one.

**Read and write those bytes in place** when a copy costs too much. The ranges count from the start of the view, and `view_byte_len` says how far they may go:

```blood
// base64(view, from, to)
let text: str = vm.with_view_bytes(view, from, to) { bytes => std.enc.base64_str(bytes, .Standard) }?
// fill(view, from, reply) with bytes that the host has
let n: u64 = vm.with_view_bytes_mut(view, from, from + reply.len()) { out => std.slice.copy_bytes(mut out, reply) }?
// decode(view, from, to, text): the text of a JavaScript string next to the bytes it goes into
let n: Option<u64> = vm.with_text_into_view(text, view, from, to) { s, out => (try std.enc.base64_decode_into(s, .Standard, mut out)).ok() }?
// compare(a, i, j, b, k, l)
let order: std.Ordering = vm.with_two_views(.{ view: a, from: i, to: j }, .{ view: b, from: k, to: l }) { x, y => std.bytes.cmp(x, y) }?
```

The callback cannot use the VM, keep the bytes or change their number: the compiler refuses it. So no script runs in between and no collection starts. An error of the callback passes through, and what it wrote stays. A range outside the view is a `RangeError`, any other value than a view a `TypeError`. A typed array over a detached buffer has no bytes. The step limit counts the range, not the whole view. Bytes that belong to an array of wider elements, such as `new Float64Array(8)`, are copied for the call, within the memory limit. In the text, a surrogate without its partner reads as U+FFFD.

**Save a waiting script** and go on in another process:

```blood
let calls: Vec<bloodjs.PendingHostCall> = host.take_pending_calls()   // keep these next to the bytes
let bytes: Vec<u8> = host.to_bytes()?

let later: bloodjs.SandboxHost = bloodjs.SandboxHost.from_bytes(bytes)?
later.resolve_call_json(calls[0].promise_id, "{\"name\":\"Ada\"}")?
let result = later.pump()?
```

**Run a game loop.** `GameHost` calls each exported system once per step. Reloading replaces the script variables while keeping the game world.

```blood
let game: bloodjs.GameHost = bloodjs.GameHost.new(100)
let _ = game.load_module("game.js", "export const systems = [{ name: 'score', run(ctx) { ctx.hud.score = ctx.tick * 10; } }];")?
game.step(1.0 / 60.0)?
let score: f64 = game.hud_score()   // 10
```

**Promise jobs** run at these points:

- `load_module` runs the jobs that the module queued. If the module or one of its jobs fails, none of them is left.
- `game.step` runs all jobs after the systems, with a step budget of their own. It fails with the first error of a system or of a `queueMicrotask` callback. A rejected promise that nobody handles is no error: the list below has it.
- `eval_sync` and `start_async` of a `SandboxHost` run only the jobs of their own script. Those that waited before, such as after `resolve_call_json`, run at the next `pump`. If `pump` reaches a limit, it drops all jobs that are left.

**Find errors that nobody handles.** After the jobs have run, ask the engine of any host for the promises that were rejected and still have no handler:

```blood
for e in host.vm.take_unhandled_rejections() { std.sys.Stdio.eprintln(e.formatted) }   // "TypeError: …"
```

- Each promise is reported once, and at most 100 between two calls. The list is saved with a snapshot.
- While jobs still wait, the list is empty, because one of them may handle the error.
- The error that ends an async script is not in it: `pump` returns that one. A script that fails leaves nothing in the list.

**Find out who is calling.** In a function that scripts call, `capture_call_sites` returns the calls that run at this moment, as a JavaScript array of the `CallSite` objects that `Error.prepareStackTrace` gets:

```blood
let sites: u64 = vm.capture_call_sites(bloodjs.VAL_UNDEFINED, 10)?   // at most 10, the innermost first
```

It never calls `Error.prepareStackTrace` or the function of `set_stack_formatter`, so it also works while one of them runs. `Error.stackTraceLimit` doesn't count, and there are never more than 1,000. A function in place of `VAL_UNDEFINED` leaves out its last call and what that called, as in `Error.captureStackTrace`. Code whose name starts with `vm.hidden_sources` only appears if no other code runs. Lines and columns need `vm.keep_source`, set before the code is loaded.

**Reload for as long as you like.** What only an old script used is freed: its code, names, literals, and object layouts. Layouts that objects share take at most a quarter of the memory limit.

## Tested like a sandbox should be

BloodJS uses Blood's `pkg/verify` plus differential ECMA-262 conformance testing:

- **Model checking:** every state of a concurrent `Promise.all` model is explored and checked against the real sandbox, including garbage collection and snapshot round-trips.
- **Fuzzing:** the parser, compiler, RegExp engine, and bytecode and snapshot loaders are fuzzed for crashes (`blood test --fuzz`). The VM also runs a fixed set of randomly generated programs on every test run.
- **Contracts:** `requires`/`ensures` clauses guard the NaN-boxed value representation, so a number can't be mistaken for an object handle.
- **Allocation budgets:** `@budget(max_heap_allocs: 0)` traps on any heap allocation in steady-state hot paths.
- **Mutation testing:** a deliberately broken sandbox mutant must be caught, or the suite fails.
- **AOT against the VM and V8:** The fixed corpus has 356 programs that must compile and match the VM bit for bit, plus 190 that the compiler must refuse. The runner also checks against V8 except for math functions whose last bit can differ. Random programs may be refused, but any that compile must match.
- **JIT against the VM:** the same programs, and modules that call the `Math` functions on hard inputs, must give the same results bit for bit.
- **Deep code:** the longest and deepest programs of 83 kinds that BloodJS accepts must run on a native stack of 512 KB, so nested code can't crash the host.
- **Endless loops:** 18 programs that never finish must hang when compiled too, because an optimizer that drops such a loop returns a result JavaScript never gives.
- **Conformance against V8 (14.6):** BloodJS passes **3,083 of 3,096 snippets (99.6%)** in [our differential suite](conformance/). See the [13 known failures](conformance/baseline.json).
- **[Test262](#vs-quickjs-ng):** The runner skipped 847 module files and 2,692 sloppy-only files. Zero tests hit the engine deadline, crashed, or reached the runner timeout.

CI runs the core and JIT suites on Linux x64, Linux arm64, and macOS arm64. The Test262 and Wasm/npm jobs run on Linux x64.

## Language support

BloodJS implements classes, closures, destructuring, generators, async iteration, promises, `Proxy`, `Reflect`, `BigInt`, typed arrays, `Map`, `Set`, weak collections, `WeakRef` and `FinalizationRegistry`. Newer built-ins include `Promise.withResolvers`, `Object.groupBy`, `Map.groupBy` and iterator helpers. See [Test262 results](conformance/README.md#test262) for the scope of the tests and known gaps.

### Scripts and modules

`Runtime.execute` runs a script. It accepts top-level `return` and `await`. The `import` statements in the npm examples run in your application, outside that script.

The Blood embedding API supports ECMAScript modules. The engine parses `import` and `export`, links bindings and evaluates the module graph. The host decides which module each specifier names and supplies its source. For example, a host can resolve `./math.js` from an in-memory table without giving scripts filesystem access.

1. Compile each source with `Vm.compile_source_module` and read its dependencies with `Vm.module_requests`.
2. Resolve those requests in the host and pass the resulting module IDs to `Vm.module_link`.
3. Call `Vm.module_instantiate` and `Vm.module_evaluate` on the entry module.

`Vm.set_module_callbacks` lets a host handle dynamic `import()` and initialize `import.meta`. The default npm sandbox has no such loader. Package lookup, network requests and timers are host services.

### Built-ins and host options

The CLI enables `Float16Array`, `Math.f16round` and the `DataView` float16 methods. Blood embedders can enable them with `vm.offer_float16()`. Some built-ins load on first use and count toward the memory limit. Call `host.vm.install_library()` to load them in advance.

The default sandbox restricts code generation from strings. A Blood host can register an evaluator and opt into direct `eval` with `SandboxHost.allow_direct_eval`. BloodJS also provides conveniences such as `structuredClone` and `queueMicrotask` outside the ECMAScript standard.

### Shared memory and Atomics

The VM supports `new.target` and subclasses of typed arrays, `Map`, `Set`, `WeakMap`, and `WeakSet`. On ordinary integer typed arrays, `Atomics` reads, writes, exchanges, and read-modify-write operations use the visible range of the view. On valid non-shared inputs `notify` returns zero and both wait methods throw a `TypeError`.

By default, a `SharedArrayBuffer` is local to one VM. The experimental shared storage backend orders scalar accesses and entire atomic operations with one mutex per group. `Atomics.isLockFree` reports `true` only for the required width of 4 bytes, consistently across agents. V8 also reports 1, 2 and 8 on Linux x64. The required result for 4 does not imply native lock-free progress. Snapshots reject live external blocks; the default VM's local `SharedArrayBuffer` stores still restore as local copies.

Trusted hosts give several VMs one `bloodjs.SharedMemory` with `SandboxHost.run_with_shared_memory`, or use `bloodjs.with_shared_blocks(limit, count)` to run a fresh VM with a group byte limit and a block count limit. Keep the VM and its handles inside the callback. The group and each participating VM reserve the full `maxByteLength` once per block, including before growth. Views and `structuredClone` share the reservation; `slice` needs a separate block. Host reads copy the requested bytes. Mutable borrows reject external storage: encode privately and pass only the bytes written to `Vm.write_view_bytes`. A range copy consists of individual accesses and is not an atomic transaction.

`Atomics.wait` on such a buffer needs a second opt-in, `vm.may_wait = true`, on a native thread that may sleep. `Atomics.notify` wakes the VMs of the group that wait on the same byte, in the order they came, through a view of any width. Each wait counts 128 bytes against the memory limit of its VM. An interrupt, the deadline or a cancelled task scope ends any wait within about 10 ms and takes it out of the queue.

`Atomics.waitAsync` waits in the same queue without blocking. The host's event loop has to help: call `vm.settle_waits()` in each turn and run the promise jobs, until it returns `false`. `vm.waits_sleep()` says how long the loop may sleep before the next time limit. Pass a `std.sys.Waker` to `SandboxHost.run_with_shared_memory` to end that sleep when another thread notifies; it is called without a lock held, perhaps still after the VM has ended. A pending wait does not keep its buffer: without a time limit it goes away with the buffer and never settles. A group holds up to 65,536 of these waits at once, and one more throws a `RangeError`. 256 further places are for threads that block. In a VM without external storage, `Atomics.waitAsync` returns at once.

### Compatibility notes

- The default sandbox uses strict-mode rules. Assigning to an undeclared name throws. The embedding API also has options for running non-strict scripts.
- RegExp matching counts toward the step budget. Snapshots omit legacy match properties such as `RegExp.$1` and `RegExp.lastMatch`.
- Calls through built-ins, getters and callbacks use the host stack and can reach the recursion limit sooner than ordinary JavaScript calls. Excessive recursion throws a `RangeError`.
- The parser limits nesting depth. The VM also limits the size of `BigInt` values and the depth of JSON input and prototype chains.
- The [differential suite](conformance/baseline.json) records specific discrepancies. Its results and the broader Test262 results cover different sets of programs.

### WebAssembly inside the VM

The npm package runs BloodJS **as Wasm**. Separately, a Blood host can expose the **`WebAssembly` API to scripts** by calling `Vm.enable_webassembly()` before creating contexts. The CLI flag is `--webassembly`.

This experimental API supports validation, compilation, instantiation and execution of a subset of WebAssembly, including module imports and exports. JavaScript Promise Integration works too: `WebAssembly.Suspending`, `WebAssembly.promising` and `WebAssembly.SuspendError`. Scripts can make and read a `WebAssembly.Tag` and a `WebAssembly.Exception`, and there is `WebAssembly.JSTag`, but modules that use exception handling are still refused. A context with `contextCodeGeneration: { wasm: false }` refuses compilation. A VM with WebAssembly enabled cannot be saved in a snapshot.

## Limits

- **`maxSteps`** counts jumps back, calls, and exceptions, one step for about 128 simple instructions without any of these, and built-in work (string, array, JSON, BigInt, and RegExp operations, and walks along prototype chains) roughly by how much data it touches. The count for the same script can change between versions. It bounds the work, not the time. A script written to be slow can run for more than ten seconds within the default 10 million steps, so set `timeoutMs` too when you need a time limit.
- **`maxMemoryBytes`** limits the script's own data and its compiled code. The Wasm memory behind it can grow to 3–4 times that.
- **Limit the length of untrusted source yourself.** The memory limit doesn't count the syntax tree that exists while a script is compiled. Compiling does stop at the deadline of the host (`deadline_ms`).
- **`timeoutMs`** runs the script in a Worker. On Bun, your call returns on time, but Bun can't stop Wasm that's already running, so the Worker keeps going until it reaches `maxSteps`. Always keep `maxSteps` finite. On Node, a time limit can take effect a second or more late in the first runs after start-up on a busy machine, while V8 is still optimising the engine's Wasm.

## Build from source

Requires the [Blood toolchain](https://github.com/anomalyco/blood) `v0.0.28`.

```sh
blood pkg fetch   # once, in a fresh clone
blood check && blood test
blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs

# The native command automatically compiles eligible loops.
./bloodjs --jit-stats -e 'let s=0; for(let i=0;i<100000;i++) s=(s+i)&65535; s;'
./bloodjs --jitless -e 'let s=0; for(let i=0;i<100000;i++) s=(s+i)&65535; s;'

# To build without any executable-memory dependency
blood build bloodjs.main --opt 3 --lto thin -o ./bloodjs-vm

./bloodjs -e '[1, 2, 3].map(n => n * 2).join(",")'
./bloodjs --async -e 'return await Promise.all([1, 2])'
./bloodjs --max-steps 1000 -e 'while (true) {}'   # StepBudgetExceeded
```

A script that leaves a rejected promise nobody handles prints the error and exits with code 1.

Build the Wasm module for the npm package. The linker script gives it the 8 MB stack that deeply nested programs need:

```sh
export BLOOD_WASM_LD="$PWD/wasm/wasm-ld.sh"   # needs Clang 20 or later, and a wasm-ld at least as new as that Clang
cd wasm && blood build bloodjs_wasm --target wasm32-unknown-unknown --emit cdylib --opt z --lto full -o ../packages/bloodjs/dist/bloodjs.wasm
```

Binaryen's `wasm-opt -Os --all-features` makes the module about 5% smaller still, but our general programs then run a few percent slower.

Compile a numeric kernel or standalone script ahead of time (see [`aot/README.md`](aot/README.md) for full `--aot`, `--aot-program`, `--fresh-node`, and `--fresh-node-timed` documentation, limits, and refusal diagnostics):

```sh
./bloodjs --aot game.js -o game_aot.blood
./bloodjs --aot-program calc.js -o ../calc/main.blood
```

Build the JIT for your machine and run its benchmarks:

```sh
blood build bloodjs_jit_cli.main --opt 3 --lto thin -o ./bloodjs-jit
./bloodjs-jit
```

## Repository

- **[`src/`](src/):** the VM, compiler, sandbox, snapshots, and RegExp engine
- **[`tests/`](tests/):** unit, property, and VM test suites
- **[`aot/`](aot/):** the AOT compiler, kernels, and AOT tests
- **[`jit/`](jit/):** the JIT, for ARM64 (NEON) and x86-64 (AVX2)
- **[`native/`](native/):** native CLI entry point with JIT enabled
- **[`wasm/`](wasm/):** WebAssembly build (zero imports)
- **[`packages/bloodjs/`](packages/bloodjs/):** universal npm package (`bloodjs`)
- **[`packages/bloodjs-jit/`](packages/bloodjs-jit/):** native JIT npm package (`bloodjs-jit`)
- **[`conformance/`](conformance/):** conformance suite, compared against V8
- **[`cf-worker/`](cf-worker/):** Cloudflare Workers example and benchmarks
- **[`benchmarks/`](benchmarks/):** workloads and full results

## License

[MIT](LICENSE)

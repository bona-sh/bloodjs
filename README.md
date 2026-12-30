<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**An embeddable JavaScript engine with a resumable sandbox, a native JIT for ARM64 and x86-64, and an optional ahead-of-time compiler.**

> **Work in progress.** Expect breaking changes and [language gaps](#language-support). On Linux x86-64 at `0b1c51fd`, the native CLI passed **44,467 of 50,572** executed Test262 files (**87.9%**; **94.5%** on language and built-ins; **99.5%** after feature filtering), ahead of QuickJS-NG 0.18.0 on all three sets. The [comparison with QuickJS-NG](#vs-quickjs-ng) breaks down the results.

The default sandbox gives scripts JavaScript built-ins and the functions you register. Your application controls access to files, the network, timers and other host services. When a script waits for a host call, you can save its state and resume it in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C. The native command links a small C shim for executable memory. Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs       # Confined VM + snapshots (universal Wasm)
npm install bloodjs-jit   # Optional JIT (the npm package is macOS arm64 only for now)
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

| One frame, on Linux x86-64 | BloodJS VM | QuickJS-NG |
|---|---:|---:|
| A [whole game tick](benchmarks/game_tick.js): 150 walkers with AI, shots, a spatial grid, events, and text | **0.74 ms** | 1.40 ms |
| AI of 64 bots | **0.09 ms** | 0.25 ms |
| 5,000 particles | **0.28 ms** | 1.18 ms |
| 1,000 flocking boids | **1.88 ms** | 5.59 ms |

The slowest 1% of the game ticks took about 1.1 ms, garbage collection included. [`benchmarks/`](benchmarks/) has the rest. For loops over thousands of entities, use `--aot` or the JIT.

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
| Linux arm64 | None yet, [download](https://github.com/bona-sh/bloodjs/releases) or build from source | In an emulator only |
| Linux x86-64 with AVX2, BMI1, BMI2, FMA, and LZCNT | None yet, [download](https://github.com/bona-sh/bloodjs/releases) or build from source | Yes |

**`Math.sin` and similar functions can differ from V8's in the last digit.** BloodJS has its own implementation of them. The VM, `--aot`, and the JIT all give the same result.

**Use the portable VM for untrusted code.** Explicit kernel and AOT code has no VM step or memory limit. The automatic tier guards each native region, charges the interpreter step budget and falls back on overflow. GC stress mode or `--no-fast-paths` disables automatic compilation. A deadline disables it for loops, and a step limit for whole functions. Executable pages and worker memory are host allocations outside the guest heap limit.

Native Blood embedders can wrap a script or a longer session in `bloodjs_jit.run_with_jit(mut host) { h => try h.eval_sync(name, source) }`. The root provides `std.tasks.PoolTasks` and `bloodjs_jit.JitMem`. See [the native entry point](native/main.blood) and its [dependency declaration](native/package.blood). Each scope owns a bounded code cache. Its worker receives numbers and operations, never VM pointers. The host retains `vm.jit_stats` when the scope ends. Snapshots contain neither the executable mappings nor their counters.

## Benchmarks

### AOT coverage

At `02c1b4c` on Linux x86-64, `--aot-program --fresh-node` compiled **28/28** unchanged [ordinary programs](benchmarks/general.js) to native executables; all 84 runs across native AOT, the default-limit VM, and standalone `d8` 15.8.62 matched byte for byte. Separate whole-library probes remain **0/3** (Acorn and Marked clear the size gate; TypeScript stays refused at the size gate).

We’ll compare speeds once we can run native executables from other AOT compilers on identical inputs and [independently verify the work timed](benchmarks/scoreboard/README.md#optional-warm-native-general-programs).

### 28 ordinary programs vs. V8 15.8 and QuickJS-NG 0.19

The JIT and VM measurements used Linux x86-64 machines (4 cores of an AMD EPYC). The engines ran the same programs and matched V8’s results. JIT ratios below 1 mean less time than standalone `d8` 15.8.62.

| BloodJS tier | Baseline | Geometric mean | Programs won | Notes |
|---|---|---:|---:|---|
| **JIT** (units on, 20 warmups) | V8 15.8 (`d8`) | **0.63×** (**1.58× faster**) | **19–21 / 28** | 3 rounds × 21 samples (`6b035205`, 9.0× vs `--jitless`); **0.73×** if `destructure_spread` (0.02×) is capped at 1×; **27 of 28 ≤ 1.36×** (only `linked_list` 2.47× >1.5×) |
| **JIT** (units on, 1,000 warmups) | V8 15.8 (`d8`) | **0.69×** (**1.44× faster**) | **14–16 / 28** | 3 rounds × 21 samples (`6b035205`, 10.0× vs `--jitless`); **0.80×** if `destructure_spread` is capped at 1×; **27 of 28 ≤ 1.45×** (only `linked_list` 2.71× >1.5×) |
| **VM** (`--jitless`, no JIT) | QuickJS-NG 0.19.0 | **1.90× faster** | **28 / 28** | 36 paired rounds (`dd220ab`, 95% CI 1.87–1.91×); closest: `spectral_norm` (1.03×), `classes` (1.14×), and `dictionary` (1.15×) |

- **Caveats for the JIT:** whole-function compilation is on by default on ARM64 and Linux x86-64 (AVX2/BMI1/BMI2/FMA/LZCNT), but only without a step budget (`--unlimited` on the CLI). The timings here do not cover step-limited runs. Only `linked_list` (2.47× at 20 warmups, 2.71× at 1,000 warmups) remains above 1.5× of V8 15.8.
- **VM startup:** deferred compilation for plain and arrow functions in uncached scripts cut jitless startup time by **24.5%** on Vue (13.1 → 9.9 ms) and **25.7%** on ReactDOM (13.6 → 10.1 ms) on Linux x86-64 (`e833e50`, 60 paired rounds).

### Game workloads (v0.5.0)

Measured earlier with `bloodjs` 0.5.0 on 19 small game and numeric workloads written for this project, comparing the portable VM (no JIT) against other embeddable interpreters (all engines run the same file and produce identical results):

| | Geomean | Rows won |
|---|---:|---:|
| vs QuickJS-NG 0.18 | **3.4× faster** (3.1× in a second run) | 19/19 |
| vs Hermes (`-O`) | **2.5× faster** | 19/19 |

## Compared with QuickJS and Psychoscript

[QuickJS](https://github.com/quickjs-ng/quickjs) is the usual choice for a small C JavaScript engine that you embed. [Psychoscript](https://github.com/anomalyco/psychoscript) is a confined, resumable JavaScript bytecode VM written in TypeScript for AI agent tool calling.

BloodJS offers snapshots, a native JIT, ahead-of-time compilation, and higher Test262 coverage in the run below. QuickJS-NG has a smaller native and Wasm binary. Psychoscript runs entirely in JavaScript and started a fresh sandbox faster in our host-call benchmark.

### vs. QuickJS-NG

Measured on rented Linux x86-64 machines (4 AMD EPYC cores) unless a row says otherwise — the 28 ordinary programs on 29 December 2026 against QuickJS-NG 0.19.0, and the remaining rows on 25 December 2026 with `bloodjs` 0.5.0 and QuickJS-NG 0.18. [`benchmarks/`](benchmarks/) has the rows and the scripts:

| | BloodJS | QuickJS-NG |
|---|---:|---:|
| Speed on 19 game and number workloads, no JIT | **3.4× faster** (19/19 won) | 1× |
| Speed on 28 ordinary programs, no JIT | **1.90× faster** (28/28 won) | 1× |
| The same on a Mac (M4 Max, v0.5.0) | **2.1× faster** (28/28 won) | 1× |
| Speed on [one big program](benchmarks/README.md#a-big-program) of many small functions, no JIT | **1.2× faster** | 1× |
| Cold start, whole process | **1.1 ms** | 1.4 ms |
| Fresh Wasm sandbox + one async host call, on Node | **0.20 ms** | 0.58 ms (QuickJS-WASI 3.6.2) |
| Pause → save → restore → resume | **0.09 ms**, 6 KB | Not built in |
| Memory of a small script, whole process (macOS arm64) | 1.34 MB | **1.28 MB** |
| Native command, stripped | 4.9 MB | **1.7 MB** |
| Wasm module (BloodJS 0.5.0) | 2.78 MB (1.01 MB gzipped) | **0.6 MB** (QuickJS-WASI 3.6.2) |

How much faster depends on the program. The first 19 are the ones that the engine was tuned on most. The [ordinary programs](benchmarks/README.md#ordinary-programs) are parsers, sorting, maps, classes and strings, and we have sped up slow spots in them too, so expect less on your own code. On Linux x86-64 against QuickJS-NG 0.19.0, BloodJS VM (`--jitless`) now wins all 28 of 28 in every paired round; the closest cases are `spectral_norm` (1.03×), `classes` (1.14×), and `dictionary` (1.15×).

Start-up times are medians of five runs, and they depend on the machine: on a slower day we measured 2.4 ms against 2.7 ms for the cold start, and 0.32 ms against 0.86 ms for the sandbox. An empty process takes 0.8 ms of the 1.1 ms. Version 0.4.0 of BloodJS made a sandbox in 0.14 ms: it had fewer built-ins to set up.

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

Measured on 28 December 2026 on macOS arm64 (M4 Max) under Bun 1.5.0, comparing a local build of **`bloodjs` 0.6.0** (Wasm) and the npm package **`psychoscript` 0.22.0** (pure JS/TS bytecode VM) in the same process on identical scripts:

| | BloodJS 0.6.0 (Wasm) | Psychoscript 0.22.0 |
|---|---:|---:|
| 28 ordinary programs ([`benchmarks/general.js`](benchmarks/general.js)) | **1.47× faster** (**20/28 won**) | 1× (8/28 won) |
| Fresh sandbox + 1 async host call | 0.21 ms | **0.05 ms** |
| Snapshot resume (`fromBytes` → finish), 1 `await` | **0.08 ms** | 0.69 ms |
| Snapshot resume, 10 concurrent `Promise.all` `await`s | **0.10 ms** | 0.66 ms |
| Snapshot resume, 100 objects + `Map` (~15 KB state) | **0.14 ms** | 0.61 ms |
| Snapshot resume, 500 chat msgs (~60 KB text) | **0.25 ms** | 0.73 ms |
| Snapshot resume, 100 KB `Uint8Array` + 1,000 objects | **0.78 ms** | 19.32 ms |
| Snapshot resume after discarding temporary data | **0.24 ms** | 0.58 ms |
| Snapshot size raw (gzip), 1 `await` | 7.0 KiB (3.2 KiB) | **6.1 KiB (1.6 KiB)** |
| Snapshot size raw (gzip), 10 concurrent `Promise.all` | **9.0 KiB** (3.8 KiB) | 17.5 KiB (**2.9 KiB**) |
| Snapshot size raw (gzip), 500 chat msgs (~60 KiB text) | **79.5 KiB** (7.8 KiB) | 112.2 KiB (**5.0 KiB**) |
| Snapshot size raw (gzip), after 500 KiB dead garbage | 19.3 KiB (3.3 KiB) | **6.6 KiB (1.8 KiB)** |

- **Speed:** Each program ran once to warm up and five times for measurement. The 1.47× geometric mean is sensitive to `linked_list` (about 395×). Psychoscript was faster on eight programs, including `regex_scan` and `string_build`.
- **Snapshots:** We measured 12 resumes after three warmups. BloodJS supplies saved call IDs and answers to `step()`; Psychoscript replays pending `idempotent` calls. BloodJS resumed faster in these cases. Its byte counts exclude the pending-call metadata stored alongside the snapshot. Psychoscript produced smaller gzip files in the examples above.
- **Deployment:** The `bloodjs` npm package uses Wasm. The native CLI, distributed separately, includes the JIT and AOT compiler. Psychoscript requires no Wasm binary.

## Embed it in a Blood program

Add the package. `Clock` and `Random` are for the engine, the other three for its command-line program, which comes with it:

```sh
blood pkg add github:bona-sh/bloodjs@v0.7.0 --caps Clock,Env,Fs,Random,Stdio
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

Requires the [Blood toolchain](https://github.com/anomalyco/blood) `v0.0.25`.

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
export BLOOD_WASM_LD="$PWD/wasm/wasm-ld.sh"   # needs Clang and wasm-ld 20 or later
cd wasm && blood build bloodjs_wasm --target wasm32-unknown-unknown --emit cdylib --opt 3 -o ../packages/bloodjs/dist/bloodjs.wasm
wasm-opt -Os --all-features ../packages/bloodjs/dist/bloodjs.wasm -o ../packages/bloodjs/dist/bloodjs.wasm   # Binaryen: 10% smaller, as fast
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

Compile a whole script into a standalone program (experimental):

```js
// calc.js
'use strict';
function twice(x) { return x * 2; }
const answer = twice(20) + 2;
console.log(answer);
```

```sh
# In your clone of BloodJS. The new package has to be outside of it.
mkdir ../calc
cat > ../calc/package.blood <<EOF
Package {
    name: "aot_program"
    toolchain: "0.0.25"
    deps: [Dep { name: "bloodjs", caps: [], source: .Git { url: "file://$PWD", rev: "$(git rev-parse HEAD)" } }]
}
EOF
./bloodjs --aot-program calc.js -o ../calc/main.blood
cd ../calc
blood pkg lock                              # once, and after a change of `rev`
blood build aot_program.main -o calc
./calc                                      # 42
```

Keep the package name `aot_program`, and let `rev` name the commit that your `bloodjs` was built from: the program uses its code for printing numbers.

- **What it takes:** a strict script of at most 8 KB, made of functions over numbers (inside them also constant objects of numbers), `const` numbers computed from them, and one `console.log(number)` at the end. The program prints the numeric result, preserving `-0`.
- **Anything else is refused:** the command says why, exits with code 1, and leaves the output file as it was. It never runs the script, in the VM or otherwise. To run it in the VM, call `bloodjs` without this option.
- **Only for scripts you trust:** compiled programs have no program-wide step, memory, or time budget. Recursive helpers and private arrays of records have fixed limits described below. All modes of `--aot-program` refuse VM limits such as `--max-steps`. As shown here it takes only `-o`. You can add one of the two options below, `--fresh-node` or `--fresh-node-timed`, but not both.

`--fresh-node` lets it take one more kind of script: functions put into an object, of which the last line calls one. The rest of the setup stays the same:

```js
// sums.js
var sums = {};
sums.odd = function () { var n = 0; for (var i = 1; i < 100; i += 2) { n += i } return n };
console.log(sums.odd());   // 2500
```

```sh
./bloodjs --aot-program --fresh-node sums.js -o ../calc/main.blood
```

With this option **you promise what the compiler cannot see**. If any of it is not so, the program can print something else than the script would:

- The input is a classic script that runs once in a fresh environment, with no preload scripts or external callers.
- Its top-level names are private to it: nothing on the global object or in a wrapper has the same names.
- The host provides the usual `console` and `performance` objects. Reading them or their `log` and `now` properties has no side effects. The built-in prototypes are unchanged.

The function that is called takes no arguments and computes one number from its own variables. The others are checked for syntax but left out. The script can have at most 512 KB. Loops can run forever outside the private array cases with work limits described below.

Loops can be `for`, `while`, and `do`, also without an end of their own, as in `for (;;)` and `while (true)`. `break` can leave the nearest loop, and `return` any of them. `continue`, labels, and a `break` from the middle of a `switch` clause are refused.

Local arrays of numbers can be filled in a counted loop, several at once. Outside the private recursive numeric array case below, each numeric array index needs a proof that the element exists. The compiler finds it by following the integers that variables and array elements can hold, through arithmetic, conditions, and loops. So `a[b[i]]` compiles if everything that is ever stored in `b` is an index of `a`.

The same proof decides how numbers are kept. A local variable or array is held in 64-bit integers if everything that is ever stored in it is an integer within 2^53 that is never `-0`. Counters, hashes, bit operations, and lookup tables then run without conversions. All others stay 64-bit floating point, as do those that are only ever read as such.

In either fresh mode, a method can keep one private `new Map()` with ASCII string keys and numeric values. It can make up to 65,536 `set` calls, read with `get(key) || fallback`, and use `forEach` to update one numeric accumulator from the value and key length. Replacing a value keeps its original insertion order.

Keys can come from splitting a short ASCII literal on a nonempty ASCII literal separator when the compiler can prove the index is in range. You promise that `Map`, its `get`, `set` and `forEach` methods, and `String.prototype.split` are the original built-ins. The separator’s prototype chain must also be unchanged: looking up `Symbol.split` on it must find no hook or getter on `String.prototype` or `Object.prototype`.

Both fresh modes support one closed registry function with nested helper functions. Helpers may read immutable numbers from their enclosing functions.

- **Helpers without recursion** can also take plain arrays of numbers from their caller, read and write elements whose index is proven to exist, and use `Math.sqrt`, `Math.round`, `Math.floor`, and `Math.imul` (also available in standalone fresh numeric functions). They cannot make such an array longer, and one call cannot pass the same array twice. You promise that `Math` is the built-in one.
- **Rectangular arrays of numbers**, such as `m[i][j]`, can be built by the method or by a helper that returns them, as in `var m = make(3, 4, function (i, j) { return i + j })`. Every row must be new and get the same constant length from counted loops. The functions passed must be written in place and only compute numbers. Both indices of each access need a proof. A row cannot be used on its own, and such an array cannot be passed to another helper. All arrays of a method and its helpers together hold at most 65,536 numbers.
- **Helpers that call themselves directly** take only numbers. Mutual recursion between them is refused.
- **One self-recursive helper can share a private numeric array** with its registry method. The method starts with a dense `var` array literal and can fill it with unconditional `push` calls in counted loops, including values from stateful numeric factories. The helper takes numeric arguments, uses loops and direct calls whose results are discarded, and can read and write dynamic numeric keys. The array cannot escape or have aliases. The compiler refuses uses that could distinguish a missing value from its numeric conversion (`NaN`), such as returning a possibly missing element directly.
- **A single recursive search helper** can also take fresh `[]` arguments alongside small integer literals. It can mark and clear indexed slots with booleans and test them in conditions. Arrays must stay in their original argument positions. The compiler refuses reads that distinguish holes from `false`, escaping arrays, and indices it cannot bound. Counted `for` loops can skip an iteration with `continue` or return early.

**Private arrays of records.** In either fresh mode, a registry method can start with `var a = []` and share it with up to eight nonrecursive local helpers. The array stays private. Helpers can take and return numbers or record references. All records must have the same one to 16 numeric fields in the same order. Fields can be initialized by stateful numeric factories in the method. Copies and indexed swaps preserve identity: changing a field through one reference updates every alias, even after `pop()` removes the array entry.

The method and helpers can use numeric keys, read `length`, call `push(record)` and call `pop()`. A missing key or empty `pop()` yields `undefined`, which can be tested before reading a field. Accessing a field on `undefined` stops the program with `TypeError`. Pushing past the maximum JavaScript array length stops it with `RangeError`. The array methods and prototype chains must be unchanged.

Each invocation allows 65,536 record allocations (including popped records), 65,536 simultaneous array properties (holes cost nothing), and 4,194,304 local helper calls and loop iterations combined across the method and its helpers. Exceeding a limit reports `Error: record allocation limit exceeded`, `Error: array property limit exceeded` or `Error: array work limit exceeded`, respectively. These errors and the exceptions above preserve prior output, print one diagnostic to stderr and exit with code 1 without replay.

Both modes can also consume a local synchronous generator directly in `for…of`. It can yield numbers from private array literals up to 24 levels deep, delegate to itself on a child guarded by `Array.isArray`, or use `yield*` on a flat numeric array. Each call starts a fresh traversal. The arrays must stay unchanged, the iterator cannot escape, and the consumer must run to completion. You promise that `Array.isArray`, the array and generator iterator prototypes, `Symbol.iterator` lookup and `next` are unchanged.

Both modes also accept `visit(build(depth))` with a literal integer depth from 0 through 62. Builders return immutable records with the same one to eight fields. At depth zero every field is `null`; otherwise each holds a fresh record built at depth minus one. A visitor checks a field against `null` before descending and returns a number. The compiler bounds construction and traversal separately at 65,536 records or visits per registry invocation, including counted loop repetitions. Each evaluation owns its records until the visitor returns.

A closed registry method can build and update local records with numeric fields and nullable links. All records share one layout of up to 16 fields. Assigning a record to another `var` preserves its identity. A link read from a field needs a local guard such as `if (p)` or `while (p !== null)` before dereference. Allocations are limited to 65,536 field slots per invocation and may repeat only in counted `for` loops. Traversal can rewire links, including cycles. As with other loops, termination is up to the script. Only a number can leave the method.

Closed methods can also fall back to **private records and values** when no faster lowering applies. A record can hold single ASCII characters, strings, numbers, private arrays and earlier records, including shorthand and numeric-only records, and its fields can be updated in place (by assignment, compound assignment, and `++`/`--`); every alias sees the change. Each property has one type across all layouts. Code can share an initialized cursor, read ASCII strings by index or `charCodeAt` (including a postfix increment), build single ASCII characters with `String.fromCharCode` when the code unit is proven within 0–127, transform and search ASCII strings with `slice`, `substring`, `trim`, `trimStart`, `trimEnd`, `padStart`, `padEnd`, `repeat`, `replace`, `replaceAll` (including `$` replacement patterns), `toLowerCase`, `toUpperCase`, `split`, `indexOf`, `lastIndexOf`, `startsWith`, `endsWith` and `includes`, convert slices or strings with `Number(...)` or unary `+`, test values with `Number.isNaN`, `Number.isFinite`, `Number.isInteger` and `Array.isArray`, call `Math.imul`, `Math.floor`, `Math.sqrt`, `Math.abs`, `Math.ceil`, `Math.trunc`, `Math.round`, `Math.min`, `Math.max`, `Math.pow`, `Math.sign` and `Math.clz32`, loop with `for`, `while`, `do…while` and `for…of` (over private arrays and ASCII strings), and dispatch on a tag switch to returning branches. Arrays of records, of text or of numbers can grow with `push` and `unshift`, shrink with `pop` and `shift`, write dense indices (updating existing elements, appending at `length`, and on numeric arrays applying compound assignments and `++`/`--` to existing elements), fill ranges in place with `fill`, copy or combine with `slice` and `concat`, search with `indexOf` and `lastIndexOf` (and `includes` on text and record arrays), reverse in place with `reverse`, sort stably in place with `sort()` (on text and number arrays) or `sort(cmp)` with an inline numeric comparator (on number, text and record arrays), iterate, search and transform with inline non-escaping callbacks via `forEach`, `map`, `filter`, `some`, `every`, `find`, `findIndex` and two-argument `reduce`, be read by index, `at` and `length`, and be passed, returned, captured or kept in a field; text arrays can also be joined with `join`; every alias sees a change. Out-of-bounds, negative or non-integer index writes stop the program with `Error: private array index out of bounds`. Other array writes and methods are refused. Helpers and callbacks cannot escape, and a function whose locals are captured cannot reenter itself.

Both modes compile the same private-value subset when its functions and top-level statements belong to an ordinary script ending in a single `console.log(expr)`, as well as single-output closed registry methods and wrapped module exports. In addition to numbers, a single-output private-value script or closed method can return and `console.log` a definite ASCII string (printed verbatim followed by a newline) or boolean (`true` or `false` followed by a newline), matching Node's `console.log`. Possibly missing values, single-character reads that may be `undefined`, records, arrays, and `undefined` outputs stay refused. No top-level binding may shadow a host or language global, and functions that are never called must still compile. This is tried only when the mode has no other way to compile the script. The limits below are then those of the whole program.

Each invocation has 1,048,576 units of work. Each helper, callback or method entry, each loop condition check, each `for…of` or array-callback iteration, and each merge step of `sort(cmp)` costs one unit. Array `shift`, `unshift` and `fill` also cost one unit per 32 elements moved or written, rounded up, and default `sort()` charges one unit per 256 bytes of merge passes and text comparisons. Array `indexOf`, `lastIndexOf` and `includes` charge one unit per 256 bytes of work, rounded up per search: 8 bytes per element visited plus the text length when comparing equal-length string contents. Searches stop charging at the first match. String `repeat`, `replace` and `replaceAll` also charge one unit per 256 bytes scanned or written. Exhaustion reports `Error: private work limit exceeded`.

Each invocation allows 4,096 bytes per constructed string and 16 MiB for everything it stores. Nothing is freed before it returns. A record takes 8 bytes for each property of the full layout, which has up to twelve distinct properties. An array takes 48 bytes and 8 for each element. A string kept in a record or an array takes 24 bytes and its length, but constants count once and single characters nothing. Buffers that grow can briefly need three times as much memory, at most 48 MiB, which is less than the 64 MiB that the interpreter allows by default. Texts in local variables of active calls are not part of the 16 MiB. Active calls share 2 MiB: each takes 512 bytes and the size of the code generated for its function. So small functions can be more than a thousand calls deep, functions up to 32 KiB of generated code at least 64, and even the largest functions at least 15, including the method. A missing character compares as `undefined`; missing numeric fields may enter arithmetic, where they convert to `NaN`. Dereferencing an absent child, array or text stops the program with `TypeError: Cannot read properties of undefined`. Exceeding a limit also stops execution with exit code 1, preserving earlier output.

**Compiled recursion limits:** apart from the helpers with tagged records above, ordinary nested recursion allows 64 simultaneous calls including the registry function. The depth limit alone leaves the total number of calls unbounded. V8 can accept deeper calls.

For the **private numeric array** case, each registry method invocation starts with fresh limits:

| Limit | What counts | Diagnostic on stderr |
|---|---|---|
| 64 active helper calls | The first helper call and its active descendants, excluding the registry method | `Error: nested call depth exceeded` |
| 4,194,304 units of work | One per helper call plus one per loop iteration inside the helper, across all depths. Array setup is excluded. | `Error: array work limit exceeded` |
| 65,536 extra properties | Distinct numeric keys outside the initial dense array. Rewriting a key or leaving a gap costs no extra slots. | `Error: array property limit exceeded` |

Exceeding any of these limits stops the program with exit code 1 and one diagnostic. Ordinary nested recursion uses the same depth diagnostic. Earlier effects, including stdout and stderr, remain intact. The program skips subsequent statements and never replays the script or falls back to the VM.

`--fresh-node-timed` takes its place for scripts that do several things in order: call functions that call each other, print numbers with `console.error` anywhere and `console.log` outside of functions, read `performance.now()`, and stop with an `Error`:

```js
// steps.js
var start = performance.now(), steps = {};
steps.half = function (x) { if (x < 1) throw Error('too small'); return x / 2 };
function run(n) { for (var i = 1; i < n; i++) console.error(steps.half(i)); return n }
console.log(run(3));                       // 3, after 0.5 and 1 on stderr
console.error(performance.now() - start);  // some milliseconds
```

```sh
./bloodjs --aot-program --fresh-node-timed steps.js -o ../calc/main.blood
```

You promise all of the above, and more:

- The global `Error` and how it captures a stack are untouched, and nothing handles or watches uncaught exceptions.
- The host supplies unmodified `performance.now`, `console.log` and `console.error`. Looking them up has no side effects.
- Both output streams work. A failed write to stderr stops the compiled program with an error.
- The clock of the system never goes back.

Use differences between `performance.now()` readings to measure elapsed milliseconds. The clock starts when the compiled program starts. An uncaught `Error` prints `Error: ` followed by its message to stderr and exits with code 1. The diagnostic omits the source location and stack. The supported form is `if (…) throw Error('text')` inside a function.

The same recursion and private array limits apply in timed mode. Other loops can still run forever, so this too is **only for scripts you trust**. Use one of the two options, not both. `bloodjs` never tries the other, and each takes some scripts that the other refuses.

With either option, if there is no program, the exit code is 1, the output file stays as it was, and nothing has run. `bloodjs` does not try another way by itself. The start of stderr says why:

| Stderr starts with | Meaning |
|---|---|
| `AOT_UNSUPPORTED:` | The script is valid, but there is no native program for it. |
| `AOT_UNCLASSIFIED:` | The parser refuses the script, which may still be valid. Check with V8. |
| `AOT_SYNTAX:` | The script has a syntax error for certain: no JavaScript engine accepts it. |
| `bloodjs error:` | Something else: wrong options, or a file that cannot be read or written. |

`AOT_SYNTAX` is only said with a proof that does not rest on the parser's refusal, and there are two: brackets that do not match, and one name that `let`, `const`, or `class` declares twice in the same block. A `/` that divides or starts a regular expression ends the search, because the parser can take one for the other: brackets count only before the first of them, and names only in a script without any.

**Every other refusal by the parser is `AOT_UNCLASSIFIED`**, and that includes many real errors, such as a `break` outside of a loop. The parser knows only strict syntax, does not know all of the newest, and refuses HTML-like comments and code that is nested too deeply. Without one of the two options, refusals have no such prefix.

Build the JIT for your machine and run its benchmarks:

```sh
cd jit && blood build bloodjs_jit.main --opt 3 --lto thin -o ../bloodjs-jit
../bloodjs-jit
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

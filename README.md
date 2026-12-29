<p align="center">
  <img src="assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# BloodJS

**A JavaScript runtime you can confine, pause, and resume, with automatic native compilation for hot JavaScript loops on ARM64 and x86-64, and an optional AOT compiler.**

> **Work in progress.** BloodJS is under active development and not yet feature-complete — expect breaking changes and [language gaps](#language-support). On [Test262](conformance/README.md#test262), the native CLI currently passes **70.5%** of all 50,572 executed files (35,633 / 50,572), **76.5%** of language and built-ins (34,728 / 45,418), and **95.1%** of language and built-ins after feature filtering (33,841 / 35,582).

BloodJS runs untrusted JavaScript with no ambient access: no filesystem, network, process, or timers. Scripts can only call the functions you hand them. A script waiting on one of those calls can be saved to a small file and resumed later, in another process or on another machine.

The core is written entirely in [Blood](https://github.com/anomalyco/blood), with no dependencies and no C. The native command links a small C shim for executable memory. Run it natively, on Cloudflare Workers, or from npm:

```sh
npm install bloodjs       # Confined VM + snapshots (universal Wasm)
npm install bloodjs-jit   # Optional JIT (the npm package is macOS arm64 only for now)
```

> **Upgrading from 0.4.0:** paused scripts that 0.4.0 saved don't load in 0.5.0, so finish or discard them first.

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

If a script leaves a rejected promise that nobody handles, such as an error in `fetch(…).then(…)`, the result has its error in `unhandledRejections`. It does not change `ok`.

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

Snapshots use `BJSS`, a compact binary format that is checksummed and structurally verified on load. A small paused script takes about 6 KB. A snapshot only loads in a build that uses the same format version, so finish or discard paused scripts before you upgrade. A snapshot cannot be taken after a `vm` context was made. The checksum catches corruption, not tampering, so sign snapshots that cross a trust boundary.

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

- **Safe to try:** a script has no files, network, or process, and an endless loop or runaway memory ends it with an error.
- **Errors the model can fix:** they name the problem, such as `SyntaxError (1:11): unexpected token in expression` or `ReferenceError: fetch is not defined`. Send them back and let it try again.
- **Wait for a person:** when a script asks for approval, [save it](#pause-here-resume-anywhere) in your database and stop the process. The answer can come days later, on another machine.
- **Repeatable:** with `determinism: { nowMs, seed }` and the same answers to its calls in the same order, a script gives the same result again. Use it to replay a failure or test an agent.
- **Cheap to start:** a fresh sandbox with one host call takes about 0.2 to 0.3 ms on Node, so every attempt can have its own. With `timeoutMs` it runs in a Worker, which adds 10 to 35 ms.

Tell the model to write plain JavaScript, not TypeScript, without `import`, `fetch`, or `setTimeout`. A script can call your functions with any arguments, so check those as you would for a request from outside, and ask a person before anything you can't undo.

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

The native `bloodjs` command starts scripts in the VM. On supported CPUs it automatically compiles eligible numeric loops, including nested loops with branches and calls to small arithmetic functions. It can also compile hot self-recursive integer functions. On ARM64, and on Linux x86-64 with AVX2, BMI1, BMI2, FMA and LZCNT, it compiles whole hot functions of ordinary scripts too, with objects, strings and closures, but only in runs without a step limit, so on the command line with `--unlimited`. `BLOODJS_X64_UNITS=0` in the environment turns that part off on x86-64. Use `--jitless` to keep the interpreter or `--jit-stats` to see how much code ran natively. `--jit-explain` lists, after the run, the functions and lines that took most time, and for each whether machine code ran there, why it did not or why it stopped (use it with `--unlimited`: scripts with a step limit stay in the interpreter). `--jit-fail-guard N` is for tests: `conformance/fail_guards.mjs` uses it to send machine code back to the interpreter at every place where it can, and compares the results with `--jitless`. The npm Wasm package and the portable Blood library use the VM. AOT runs only on request.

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

**`--aot` gives the VM's results bit for bit, or refuses to compile.** It accepts numbers, booleans, typed arrays, config objects, functions, and ordinary control flow. Anything else (strings, closures over changing variables, recursion, dynamic arrays, `Math.random`) is a compile error that says what to change. Random programs and a fixed set are checked against both the VM and V8 ([`conformance/aot/`](conformance/aot/)).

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

Measured on rented Linux x86-64 machines (4 cores of an AMD EPYC). All engines run the same files and produce identical results (verified against V8).

### 28 ordinary programs vs. V8 15.8 and QuickJS-NG 0.19

[`benchmarks/general.js`](benchmarks/general.js) covers 28 ordinary JavaScript programs (parsers, sorting, maps, classes, strings, regex, generators, trees, and numeric loops). V8 timings use standalone `d8` 15.8.62; lower AOT/JIT ratios mean less time than V8:

| BloodJS tier | Baseline | Geometric mean | Programs won | Notes |
|---|---|---:|---:|---|
| **AOT** (`--aot-program`, warm) | V8 15.8 (`d8`) | **0.355×** (**2.82× faster**) | **26 / 28** | 9 paired rounds (`759e2d4`); only `vm_interpreter` (1.27×) and `heap_queue` (1.17×) trail |
| **AOT** (`--aot-program`, cold start) | V8 15.8 (`d8`) | **0.165×** (**6.07× faster**) | **28 / 28** | Whole process from start to exit, 9 paired rounds (`759e2d4`) |
| **JIT** (units on, 20 warmups) | V8 15.8 (`d8`) | **0.82×** (**1.22× faster**) | — | 3 alternating rounds (`d3039e1`); **0.94×** if `destructure_spread` (0.02×) is capped at 1×; 8 of 28 still >1.5× |
| **JIT** (units on, 1,000 warmups) | V8 15.8 (`d8`) | **0.89×** (**1.12× faster**) | — | 3 alternating rounds (`d3039e1`); **1.02×** if `destructure_spread` is capped at 1×; 11 of 28 still >1.5× |
| **VM** (`--jitless`, no JIT) | QuickJS-NG 0.19.0 | **1.85× faster** | **28 / 28** | 36 paired rounds (`e0d6848`, 95% CI 1.83–1.86×); closest: `spectral_norm` (1.06×), `classes` & `dictionary` (1.15×) |

- **Caveats for the JIT:** whole-function compilation is on by default on ARM64 and Linux x86-64 (AVX2/BMI1/BMI2/FMA/LZCNT), but only without a step budget (`--unlimited` on the CLI). With a step limit, scripts stay in the interpreter (3.58× / 4.31× V8's time on the 28 programs). The largest remaining JIT gaps against V8 15.8 are `generators`, `expression_parser`, `linked_list`, `regex_scan`, and `matmul_nested_arrays`.
- **Caveats for AOT:** all 28 small benchmark programs compile natively, but large real-world libraries (Marked, Acorn, TypeScript) are still refused by `--aot-program`.
- **VM startup:** deferred compilation for plain and arrow functions in uncached scripts cut jitless startup time by **24.5%** on Vue (13.1 → 9.9 ms) and **25.7%** on ReactDOM (13.6 → 10.1 ms) on Linux x86-64 (`e833e50`, 60 paired rounds).

### Game workloads (v0.5.0)

Measured earlier with `bloodjs` 0.5.0 on 19 small game and numeric workloads written for this project, comparing the portable VM (no JIT) against other embeddable interpreters (all engines run the same file and produce identical results):

| | Geomean | Rows won |
|---|---:|---:|
| vs QuickJS-NG 0.18 | **3.4× faster** (3.1× in a second run) | 19/19 |
| vs Hermes (`-O`) | **2.5× faster** | 19/19 |

## Compared with QuickJS and Psychoscript

[QuickJS](https://github.com/quickjs-ng/quickjs) is the usual choice for a small C JavaScript engine that you embed. [Psychoscript](https://github.com/anomalyco/psychoscript) is a confined, resumable JavaScript bytecode VM written in TypeScript for AI agent tool calling.

Pick BloodJS to run untrusted scripts in a Wasm or native sandbox with sub-millisecond snapshot resume, to run with an automatic JIT or `--aot`, or to embed in Blood. Pick QuickJS if you need the smallest C engine or the widest language coverage. Pick Psychoscript if you want pure JS/TS with no Wasm binary and the fastest fresh startup inside Node ≥ 24 or Bun ≥ 1.4.

### vs. QuickJS-NG

Measured on rented Linux x86-64 machines (4 AMD EPYC cores) unless a row says otherwise — the 28 ordinary programs on 28 December 2026 against QuickJS-NG 0.19.0, and the remaining rows on 25 December 2026 with `bloodjs` 0.5.0 and QuickJS-NG 0.18. [`benchmarks/`](benchmarks/) has the rows and the scripts:

| | BloodJS | QuickJS-NG |
|---|---:|---:|
| Speed on 19 game and number workloads, no JIT | **3.4× faster** (19/19 won) | 1× |
| Speed on 28 ordinary programs, no JIT | **1.85× faster** (28/28 won) | 1× |
| The same on a Mac (M4 Max, v0.5.0) | **2.1× faster** (28/28 won) | 1× |
| Speed on [one big program](benchmarks/README.md#a-big-program) of many small functions, no JIT | **1.2× faster** | 1× |
| Cold start, whole process | **1.1 ms** | 1.4 ms |
| Fresh Wasm sandbox + one async host call, on Node | **0.20 ms** | 0.58 ms (QuickJS-WASI 3.6.2) |
| Pause → save → restore → resume | **0.09 ms**, 6 KB | Not built in |
| Memory of a small script, whole process (macOS arm64) | 1.34 MB | **1.28 MB** |
| Native command, stripped | 4.9 MB | **1.7 MB** |
| Wasm module (BloodJS from this checkout) | 2.78 MB (1.01 MB gzipped) | **0.6 MB** (QuickJS-WASI 3.6.2) |

How much faster depends on the program. The first 19 are the ones that the engine was tuned on most. The [ordinary programs](benchmarks/README.md#ordinary-programs) are parsers, sorting, maps, classes and strings, and we have sped up slow spots in them too, so expect less on your own code. On Linux x86-64 against QuickJS-NG 0.19.0, BloodJS VM (`--jitless`) now wins all 28 of 28 in every paired round; the closest cases are `spectral_norm` (1.06×), `classes` (1.15×), and `dictionary` (1.15×).

Start-up times are medians of five runs, and they depend on the machine: on a slower day we measured 2.4 ms against 2.7 ms for the cold start, and 0.32 ms against 0.86 ms for the sandbox. An empty process takes 0.8 ms of the 1.1 ms. Version 0.4.0 of BloodJS made a sandbox in 0.14 ms: it had fewer built-ins to set up.

| | BloodJS | QuickJS-NG |
|---|---|---|
| **Language** | ES5.1 and ES2015–ES2020, with [gaps](#language-support) | Nearly all of modern JavaScript, with `Proxy`, `eval`, and `import` |
| **Limits** | Steps, memory, call depth, and time | Memory, stack size, and a callback that can stop the script |
| **Waiting scripts** | Can be saved to bytes and resumed on another machine | Stay in the process that started them |
| **Compiled code** | Automatic whole-function JIT (ARM64, Linux x86-64) and `--aot` / `--aot-program` | None, bytecode only |
| **Written in** | Blood | C |
| **Embed from** | [Blood](#embed-it-in-a-blood-program), JavaScript, and Wasm | C, and other languages through bindings |
| **Maturity** | New, and few programs use it yet | In use since 2019 |

| [Test262](conformance/README.md#test262) on this checkout | BloodJS | QuickJS-NG 0.18.0 |
|---|---:|---:|
| All 50,572 files run | 70.5% | 80.8% |
| Language and built-ins (45,418 files) | 76.5% | 86.6% |
| Language and built-ins after feature filtering (35,582 files) | 95.1% | 99.1% |

### vs. Psychoscript

Measured on 28 December 2026 on macOS arm64 (M4 Max) under Bun 1.5.0, comparing the npm packages **`bloodjs` 0.6.0** (Wasm) and **`psychoscript` 0.22.0** (pure JS/TS bytecode VM) in the same process on identical scripts:

| | BloodJS 0.6.0 (Wasm) | Psychoscript 0.22.0 |
|---|---:|---:|
| 28 ordinary programs ([`benchmarks/general.js`](benchmarks/general.js)) | **1.47× faster** (**20/28 won**) | 1× (8/28 won) |
| Fresh sandbox + 1 async host call | 0.21 ms | **0.05 ms** |
| Snapshot resume (`fromBytes` → finish), 1 `await` | **0.08 ms** | 0.69 ms |
| Snapshot resume, 10 concurrent `Promise.all` `await`s | **0.10 ms** | 0.66 ms |
| Snapshot resume, 100 objects + `Map` (~15 KB state) | **0.14 ms** | 0.61 ms |
| Snapshot resume, 500 chat msgs (~60 KB text) | **0.25 ms** | 0.73 ms |
| Snapshot resume, 100 KB `Uint8Array` + 1,000 objects | **0.78 ms** | 19.32 ms |
| Snapshot size raw (gzip), 1 `await` | 7.0 KB (3.2 KB) | **6.1 KB (1.6 KB)** |
| Snapshot size raw (gzip), 10 concurrent `Promise.all` | **9.0 KB** (3.8 KB) | 17.5 KB (**2.9 KB**) |
| Snapshot size raw (gzip), 500 chat msgs (~60 KB text) | **79.5 KB** (7.8 KB) | 112.2 KB (**5.0 KB**) |
| Snapshot size raw (gzip), after 500 KB dead garbage | 19.3 KB (3.3 KB) | **6.6 KB (1.8 KB)** |

- **Speed:** BloodJS Wasm wins 20 of 28 ordinary programs (1.47× geometric mean, with a large win on `linked_list` and 1.3–4.8× wins on numeric, loop, and data-structure workloads). Psychoscript wins on `regex_scan` and `string_build` because it delegates RegExp and strings to the host JS engine, whereas BloodJS runs its own step-metered engine inside Wasm.
- **Snapshots:** BloodJS restores and resumes **3–25× faster** across all tested workloads and produces smaller raw blobs for concurrent `Promise.all` and large object/message graphs; Psychoscript's snapshots compress smaller with gzip and strip dead garbage more aggressively. BloodJS pauses deterministically on any pending host call and feeds answers back via `step()` without re-running the call; Psychoscript suspends mid-flight and re-runs in-flight `idempotent` host calls on resume (and also offers experimental persistent sessions with lazy binding unloading).
- **Runtime & deployment:** Psychoscript is pure JS/TS (no Wasm binary, ~1.7 MB unpacked, requires Node ≥ 24 or Bun ≥ 1.4). BloodJS ships a 3.4 MB Wasm module (1.3 MB tarball) that runs on Node ≥ 20, Bun, browsers, and Cloudflare Workers, plus a native binary with an automatic JIT and `--aot`.

## Embed it in a Blood program

Add the package. `Clock` and `Random` are for the engine, the other three for its command-line program, which comes with it:

```sh
blood pkg add github:bona-sh/bloodjs@v0.5.1 --caps Clock,Env,Fs,Random,Stdio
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

**Run a game loop.** `GameHost` calls each exported system once a step, and keeps its state when you reload the module:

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
- **Conformance against V8 (14.6):** BloodJS passes **3,080 of 3,096 snippets (99.5%)** in [our differential suite](conformance/). See the [16 known failures](conformance/baseline.json).
- In [Test262](conformance/README.md#test262), the native CLI passes **35,633 of 50,572 files (70.5%)**. We skipped 3,539 sloppy-only or module files. Five tests hit the engine’s 10-second deadline and failed. No process crashed or reached the runner’s 20-second timeout. The higher **95.1%** score covers only language and built-in tests after filtering by feature tags.

CI runs the core and JIT suites on Linux x64, Linux arm64, and macOS arm64. The Test262 and Wasm/npm jobs run on Linux x64.

## Language support

BloodJS runs the commonly used parts of strict-mode **ES5.1 and ES2015–ES2020**: classes, closures, destructuring, spread, template literals, `async`/`await`, `Promise.{all,race,allSettled,any}`, optional chaining, `??`, labels, private class members, generators, async generators, `for await`, tagged templates, `Symbol`, property descriptors, `BigInt`, `Map`, `Set`, `WeakMap`, `WeakSet`, `Reflect`, `JSON`, `Date`, and typed arrays (`Float32Array`, `Float64Array`, `Int32Array`, `Uint32Array`, `Int16Array`, `Uint16Array`, `Uint8Array`, `Int8Array`, `Uint8ClampedArray`, `BigInt64Array`, `BigUint64Array`), which can share an `ArrayBuffer`. The CLI and V8 enable `Float16Array`, `Math.f16round`, `DataView.prototype.getFloat16` and `setFloat16` by default. Other BloodJS hosts opt in with `vm.offer_float16()`. Compiled code leaves them to the VM. An entry of a `WeakMap` or `WeakSet` goes away, and its memory is free again, once its key is no longer used. Iterator helpers such as `map` and `take` work too. RegExp has lookahead, lookbehind, named groups, backreferences, `\p{…}`, and the `d` flag, and matching counts towards the step limit, so a bad pattern can't hang the host.

Some newer functions work too: `toSorted`, `toReversed`, `toSpliced`, and `with` of arrays, the `Set` methods such as `union`, `Object.groupBy`, `Map.groupBy`, and `structuredClone`. Every host has the same built-ins: the command, an engine in your program, and the npm package. The one exception is the 16-bit floats above, which a host has to turn on. The code behind some of them loads when a script first uses it, and counts towards the memory limit from then on. To load it ahead of time, call `host.vm.install_library()`.

The VM supports `new.target` and subclasses of typed arrays, `Map`, `Set`, `WeakMap`, and `WeakSet`. On ordinary integer typed arrays, `Atomics` reads, writes, exchanges, and read-modify-write operations use the visible range of the view. On valid non-shared inputs `notify` returns zero and both wait methods throw a `TypeError`.

Worker sharing is disabled. The experimental shared storage backend orders scalar accesses and entire atomic operations with one mutex per group. `Atomics.isLockFree` reports `true` only for the required width of 4 bytes, consistently across agents. V8 also reports 1, 2 and 8 on Linux x64. The required result for 4 does not imply native lock-free progress. Snapshots reject live external blocks; the default VM's local `SharedArrayBuffer` stores still restore as local copies.

Trusted hosts give several VMs one `bloodjs.SharedMemory` with `SandboxHost.run_with_shared_memory`, or use `bloodjs.with_shared_blocks(limit, count)` to run a fresh VM with a group byte limit and a block count limit. Keep the VM and its handles inside the callback. The group and each participating VM reserve the full `maxByteLength` once per block, including before growth. Views and `structuredClone` share the reservation; `slice` needs a separate block. Host reads copy the requested bytes. Mutable borrows reject external storage: encode privately and pass only the bytes written to `Vm.write_view_bytes`. A range copy consists of individual accesses and is not an atomic transaction.

`Atomics.wait` on such a buffer needs a second opt-in, `vm.may_wait = true`, on a native thread that may sleep. `Atomics.notify` wakes the VMs of the group that wait on the same byte, in the order they came, through a view of any width. Each wait counts 128 bytes against the memory limit of its VM. An interrupt, the deadline or a cancelled task scope ends any wait within about 10 ms and takes it out of the queue.

`Atomics.waitAsync` waits in the same queue without blocking. The host's event loop has to help: call `vm.settle_waits()` in each turn and run the promise jobs, until it returns `false`. `vm.waits_sleep()` says how long the loop may sleep before the next time limit. Pass a `std.sys.Waker` to `SandboxHost.run_with_shared_memory` to end that sleep when another thread notifies; it is called without a lock held, perhaps still after the VM has ended. A pending wait does not keep its buffer: without a time limit it goes away with the buffer and never settles. A group holds up to 65,536 of these waits at once, and one more throws a `RangeError`. 256 further places are for threads that block. In a VM without external storage, `Atomics.waitAsync` returns at once.

**Not supported**

- `import` and some subclasses of built-ins, including `Array` and `Promise`
- `Proxy`, `Intl`, `WeakRef`, `FinalizationRegistry`, `SharedArrayBuffer`, and `setTimeout`
- **Methods:** `Promise.withResolvers`, `Promise.try`, and `Error.captureStackTrace`
- **RegExp:** the `v` flag
- **Left out for safety:** `eval`, `import()`, and making functions from text. `Function` exists for `instanceof`, `f.constructor`, and its prototype, but calling it, with or without `new`, throws an `EvalError`, as do the constructors of async functions and generators
- **Left out because new code doesn't use them:** sloppy mode, `with`, `__defineGetter__` and its three relatives, `getYear`, `setYear`, and `toGMTString` of dates, `compile` of a RegExp, and the HTML methods of strings, such as `"text".bold()`

This list covers what we know about. Anything else added after ES2020 is probably missing too.

**Works differently from V8:**

- All code is strict: assigning to an undeclared name throws, and `this` is `undefined` in a plain call.
- `return` is allowed at the top level. Without it, a script's result is its last expression statement. A value inside `if`, `try`, or a loop doesn't count.
- Splitting an emoji by index (`"😀"[0]`) doesn't give the same half-character. Half of a surrogate pair on its own (`"\ud83d"`) is stored as U+FFFD, so two halves can't be joined back, and `isWellFormed` is always `true`.
- Wrapper objects such as `new Number(1)` and `Object("a")` work, but `console.log` prints them like the plain value, and your program gets the plain value too.
- Plain calls can nest 10,000 deep. Calls that go through a built-in function, such as a callback of `map`, a getter, or `toString`, use the host's stack and nest far less: from about 20 deep on a small thread. Going over throws a `RangeError`, which a script can catch.
- Deleting keys from an object with many of them is slow, because the keys keep their order: with 20,000 keys, a delete takes about 100 times as long as in a `Map`. After a delete, finding keys in an object with 500 to 4,000 of them is slower too. Without deletes, objects are as fast as a `Map`, and about 300,000 short keys with numbers fit in the default 32 MB.
- String methods look up pattern methods such as `Symbol.replace` only on objects, as in V8.
- Every error has its own `stack` accessor, and `Error.prototype` has none. V8 does the same. The newer rule tested by Test262 puts it on `Error.prototype` only.
- Async iteration over a sync iterator can miss cleanup after a rejected value or a missing `throw` method. `WeakMap.prototype` lacks `getOrInsert` and `getOrInsertComputed`.
- `lastIndex` of a RegExp is a whole number: `re.lastIndex = -1` reads back as `0`, and an object converts to a number when it is assigned, not when the RegExp runs.
- A snapshot does not hold `RegExp.$1`, `RegExp.lastMatch` and the like.
- The state of a RegExp match counts towards the memory limit, about 300 bytes for each repeat of a group (`(?:a|b)*`). Repeating a single character or class (`[ab]*`) takes none. Groups can nest up to 255 deep. What `RegExp.$1` and the like need of the last match, less than 700 bytes in each vm context, doesn't count, but its text does.
- `JSON.parse` throws a `RangeError` for data nested more than 500 deep, and so does making a prototype chain longer than 1,000 objects.
- Every kind of object takes properties of your own, also functions, arrays, Maps, typed arrays, and promises. Where a built-in function would have to use such a property and can't, it throws a `TypeError`: resolving with a promise whose own `then` is not a function.
- `localeCompare` and the `toLocale…` methods follow the rules of English. A locale with other rules throws an error: `es` for sorting, `tr` for upper case, `de` for numbers.
- A `BigInt` can have at most 2^20 bits. Going over throws a `RangeError`.
- An object used as a key in `o[key] += 1` or `o[key]++` converts to text once, as the standard says. V8 converts it for the read and again for the write.
- A call can have any number of arguments, and a function about 30,000 parameters and variables. With more, it is refused with an error. Chains of operators, calls, members, `? :`, and `else if` can have any length.
- Deeply nested code is refused with an error too, because the compiler uses the host's stack: about 110 parentheses, calls, or arrays inside each other, 140 `try`, 100 `if` or `while`, 60 `for` loops, functions, or classes, and 40 to 50 function or class expressions. `--aot` takes about 110 parentheses, but 45 `? :`, 28 `for` loops, and 27 function calls.
- Built-in methods can't be replaced (`Array.prototype.map = …`), and neither can `Math`, those of its functions that compile to instructions (such as `Math.sin`), `NaN`, and `Infinity`: that throws a `TypeError`. The getters of built-in prototypes, such as `size` of `Map.prototype`, can't be replaced either. The property descriptors of all these say so: `writable` and `configurable` are false, where V8 gives true.
- You can add properties to the prototypes of `Object`, `Array`, `String`, `Number`, `BigInt`, `Map`, `Set`, `RegExp`, `ArrayBuffer`, `Iterator`, the error types, and the typed arrays. All values see them, and `for…in` lists them. Accessors are refused there. The other built-in prototypes, such as those of `Boolean`, `Symbol`, `Date`, `Promise`, `WeakMap`, and functions, throw a `TypeError`.
- Arrays, strings, and typed arrays don't see a number that is a name on `Object.prototype` (`Object.prototype[3] = 'x'`, then `[1, 2][3]`), and a read-only property there doesn't stop an object from getting its own by assignment.
- The prototype of a function can only be another function: `Child.__proto__ = Parent` works. That of a class that extends another, an array, a `Map`, or another built-in value can't be changed, with `__proto__` or `Object.setPrototypeOf`, and such a value can't be the prototype of an object: all throw a `TypeError`. Built-in prototypes can: `Object.create(Array.prototype)` inherits `map` and the rest.
- A method that a getter returns is read after the arguments of its call when the getter comes from `Object.defineProperty` and not from a class or object literal. That shows only if both do something visible.
- Error messages show at most the first 1,000 bytes of a value.
- `byteLength`, `byteOffset`, and `buffer` of an `ArrayBuffer` or `DataView` are properties of the object itself, and a script can assign to them.
- `arguments` is a real array: `Array.isArray(arguments)` is `true`.
- Functions keep no source text: `String(fn)` gives `function name() { [native code] }`.
- `next` of one kind of built-in iterator also accepts an iterator of another kind.
- `structuredClone` throws a plain `Error` for what it can't copy, such as a function or a symbol.
- Iterator helpers close the iterator on a bad argument (`it.map(5)` calls `it.return()`, then throws), as in V8. `take` and `drop` throw a `RangeError` for finite counts over 2^53 − 1; V8 accepts them.

### WebAssembly inside the VM

A host written in Blood can give scripts `WebAssembly` with `Vm.enable_webassembly()`, before it makes `vm` contexts. The command has `--webassembly` for trying it. It is off otherwise, and in the npm package. This is work in progress:

- **Works:** `WebAssembly.Module` with `imports`, `exports`, and `customSections`, `WebAssembly.validate`, `CompileError`, `LinkError`, and `RuntimeError`. A module is checked completely before a script gets it.
- **Not yet:** `Instance`, `Memory`, `Table`, `Global`, `compile`, and `instantiate`. They throw an error that says so (the last two reject), so no code of a module runs.
- **Modules** can use WebAssembly 2.0 without SIMD: mutable globals, sign extension, saturating conversions, several results, bulk memory, and reference types. Constant expressions can also add, subtract, and multiply.
- **Refused with a `CompileError`:** SIMD, threads and shared memory, exceptions, tail calls, garbage collection, typed references, tables with an initial value, more than one memory, and 64-bit memory. V8 compiles these. It also takes a segment of elements whose type is a number, which WebAssembly forbids.
- **Limits** on the size of modules are those of V8. The memory and step limits of the VM count for checking too.
- A `vm` context gets a `WebAssembly` of its own, and one made with `contextCodeGeneration: { wasm: false }` refuses to compile.
- A VM with WebAssembly can't be saved in a snapshot.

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

Compile a whole script into a program of its own (**experimental**, not in a release yet):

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

- **What it takes:** a strict script of at most 8 KB, made of functions over numbers (inside them also constant objects of numbers), `const` numbers computed from them, and one `console.log(number)` at the end. The program prints standard ECMAScript number formatting, `-0` included.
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

- The script runs once, as a classic script (not a module), in a new Node process of its own. Nothing ran there before it, such as a `--require`, and nothing else looks at it or calls into it.
- Its top-level names are private to it: nothing on the global object or in a wrapper has the same names.
- `console` and `performance` are those of Node, and reading them or their `log` and `now` has no effect. The built-in prototypes are unchanged.

The function that is called takes no arguments and computes one number from its own variables. The others are checked for syntax but left out. The script can have at most 64 KB. Loops can run forever outside the private array cases with work limits described below.

Loops can be `for`, `while`, and `do`, also without an end of their own, as in `for (;;)` and `while (true)`. `break` can leave the nearest loop, and `return` any of them. `continue`, labels, and a `break` from the middle of a `switch` clause are refused.

Local arrays of numbers can be filled in a counted loop, several at once. Outside the private recursive numeric array case below, each numeric array index needs a proof that the element exists. The compiler finds it by following the integers that variables and array elements can hold, through arithmetic, conditions, and loops. So `a[b[i]]` compiles if everything that is ever stored in `b` is an index of `a`.

The same proof decides how numbers are kept. A local variable or array is held in 64-bit integers if everything that is ever stored in it is an integer within 2^53 that is never `-0`. Counters, hashes, bit operations, and lookup tables then run without conversions. All others stay 64-bit floating point, as do those that are only ever read as such, so every result is the one that V8 gives.

In either fresh mode, a method can keep one private `new Map()` with ASCII string keys and numeric values. It can make up to 65,536 `set` calls, read with `get(key) || fallback`, and use `forEach` to update one numeric accumulator from the value and key length. Replacing a value keeps its original insertion order.

Keys can come from splitting a short ASCII literal on a nonempty ASCII literal separator when the compiler can prove the index is in range. You promise that `Map`, its `get`, `set` and `forEach` methods, and `String.prototype.split` are the original built-ins. The separator’s prototype chain must also be unchanged: looking up `Symbol.split` on it must find no hook or getter on `String.prototype` or `Object.prototype`.

Both fresh modes support one closed registry function with nested helper functions. Helpers may read immutable numbers from their enclosing functions.

- **Helpers without recursion** can also take plain arrays of numbers from their caller, read and write elements whose index is proven to exist, and use `Math.sqrt` and `Math.round`. They cannot make such an array longer, and one call cannot pass the same array twice. You promise that `Math` is the built-in one.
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

Closed methods with recursive helpers can also build **immutable tagged records**. A record can hold single ASCII characters, numbers and earlier records. Each property has one type across all layouts. Nested helpers can share an initialized cursor and read ASCII strings by index, including a postfix increment, or convert a two-bound slice to a number. A tag switch can dispatch to returning branches. Helpers cannot escape, and a function whose locals are captured cannot reenter itself.

Each invocation allows 64 active calls including the method, 1,048,576 helper or method entries and loop condition checks combined, 4,096 bytes per constructed string, and 65,536 field slots. Each allocation reserves the full layout of up to eight distinct properties. A missing character compares as `undefined`; missing numeric fields may enter arithmetic, where they convert to `NaN`. Dereferencing an absent child stops the program with `Error: missing private receiver`. Exceeding a limit also stops execution with exit code 1, preserving earlier output.

**Compiled recursion limits:** ordinary nested recursion allows 64 simultaneous calls including the registry function. The depth limit alone leaves the total number of calls unbounded. V8 can accept deeper calls.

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
- `performance.now`, `console.log`, and `console.error` are Node's own, and looking them up has no effect.
- Both output streams work. If stderr cannot be written, **the program stops there with an error, while Node goes on**.
- The clock of the system never goes back.

The program differs from Node in two things you can see. `performance.now()` counts milliseconds from the start of the program, not of Node, and with another resolution, so only differences between two reads mean something. And for an uncaught `Error`, stderr gets `Error: ` and the message, without the place in the script and the stack. The exit code is 1, as in Node. The throw has to be `if (…) throw Error('text')` in a function.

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

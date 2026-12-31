# BloodJS benchmarks

## Run all seven groups

Use the Node version in `.node-version`, npm, Git and the [Blood toolchain](../README.md#build-from-source). Start in the repository root on Linux x86-64 with network access. The first run fetches external sources and builds bundles under `.cache/standard-benchmarks/`.

```sh
node tools/check-node.mjs
blood pkg fetch
blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs
D8=$(bash benchmarks/install-d8.sh) || exit 1
export D8
node benchmarks/standard/run.mjs --suite all --json .cache/standard-benchmarks/results.json
```

The [runner](standard/README.md) measures the native BloodJS CLI with the JIT enabled and standalone V8 `d8` 15.8.62. Node drives the harness. Use `--no-d8` to run BloodJS alone.

| Group | Measurement |
|---|---|
| `octane` | Octane 2.0 scores (higher is better) |
| `sunspider`, `ares6`, `jetstream-js` | Timings for SunSpider, ARES-6 and selected pure-JS JetStream 3 workloads |
| `kraken` | Kraken 1.1 timings across fresh processes, excluding input setup |
| `web-tooling` | V8 Web Tooling timings for bundled developer tools |
| `react-apps` | Local app workloads using React, Preact, Marked, Zod and Immer |

Elapsed times are in milliseconds (lower is better). The JetStream groups do not yield a full JetStream score. The app workloads do not measure browser performance. Keep each group's units and results separate. Check JSON for errors and missing measurements before interpreting any aggregate. Record the engine and suite revisions, host, command and warmup settings when sharing results.

The [benchmark workflow](../.github/workflows/bench.yml) uploads JSON per platform. Only Linux x86-64 compares against d8. Shared runners vary in speed, so compare engines within one run.

## Targeted diagnostics and historical measurements

The following tools exercise specific engine features separately from the standard harness.

The published tables and checked-in `results.json` are historical. The tables were measured on 25 December 2026 with `bloodjs` 0.5.0 and `bloodjs-jit` 0.4.0, on rented Linux x86-64 machines (4 cores of an AMD EPYC). Their Node 22.22 columns use V8 12.4. Times are in **µs**, lower is faster. A ratio below 1 means BloodJS was slower.

The machines are shared, so ratios move with what else runs on them. For table 1, a second run gave 3.14× against QuickJS instead of 3.45×. A run while the machine was busy gave 5.36×, which we don't use.

| Script | What it measures |
|---|---|
| `node benchmarks/run_compare.mjs --passes 6` | VM and JIT workloads (tables 1 and 2), plus AOT kernels. Writes `results.json`. |
| `node benchmarks/call_tiers.mjs VM,./bloodjs,--jitless,--jit-stats Native,./bloodjs,--jit-stats` | One million method calls. Rotate fresh processes, time the guest, and check the result and tier counters on every run. Includes compilation during the measured loop. |
| `node benchmarks/script_tiers.mjs ./bloodjs benchmarks/json_parse.js` | Parse records, nested values, numbers, escaped Unicode strings, and records with a reviver. Each process serializes its inputs once before warmup. Each timed call parses one string and reads part of the result. |
| `node benchmarks/run_big_program.mjs` | [A big program](#a-big-program) of many small functions, against QuickJS-NG. |
| `bloodjs --max-steps 2000000000 benchmarks/game_tick.js`, and the same file in `qjs` | [A whole game tick](#a-whole-game-tick), against QuickJS-NG. |
| `node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]` | Sandbox start-up and one host call, against QuickJS-WASI. |
| `node benchmarks/run_wasm_aot.mjs` | Checks that Wasm and JavaScript scores after five frames match Node’s result. |
| `node benchmarks/run_cold_start.mjs` | Cold start of the native binary. |
| `bloodjs --quick --suite sandbox` | `Promise.all` fan-out and snapshot round trip. |

These are small synthetic loops written for this project, not an industry benchmark. Measure your own workload before you choose an engine.

### Comparing the script tiers

`node benchmarks/script_tiers.mjs ./bloodjs benchmarks/json_parse.js` times d8 (if configured), the interpreter and the native CLI. The default is 20 warmups followed by 21 timed calls per program and engine. It checks return values against Node and reports medians and JIT counters.

Use `WARMUPS` and `SAMPLES` to change the interval counts. With `BATCH=8`, each interval includes eight calls and the stores of their results. The reported time is per call. Keep the single-call and batched numbers separate because batching changes the warmup and what the timer covers.

Supply the script explicitly. It must define `now()`, `say()` and `T.name = ...` for each zero-argument workload returning a primitive value. It must skip its own driver when `ONLY` is `"__none__"`. Loading the program is outside the timed intervals.

Set `BASELINE` to a second BloodJS executable to time it alongside the available engines. To measure allocation removal, build the two revisions with the same flags and run

```sh
BASELINE=./before WARMUPS=40 SAMPLES=31 node benchmarks/script_tiers.mjs ./after benchmarks/temporary_values.js
```

Five programs exercise short-lived records, tuples, inlined updates and rest arguments. The escaping records control publishes the objects and requires real storage. In the JSON, `beforeOverNative` above 1 means a speedup and `nativeOverV8` below 1 means BloodJS was faster. The CLI runs with `--unlimited`. The JIT counters include both warmup and measurement. A loop hit or a whole-function entry shows that some compiled code ran, without measuring how much time the program spent in it.

## How the engines are compared

The BloodJS VM and the other interpreters run [`zomi_workloads.js`](zomi_workloads.js) unchanged. The JIT runs the same kernels from the same start in a separate benchmark program. The engines take turns for several passes (six for the tables below), and each row keeps its fastest pass, which filters out other load on the machine.

The first nine workloads are games that change as they run, and some frames cost more than others. So every engine times the same ones: the first 60, 300, or 600 frames of a fresh game, again and again.

After 60 frames, each run reports a score and a checksum of its state. The BloodJS VM, JIT, and `--aot`, QuickJS-NG, Hermes, JSC, Node, and Bun agree **exactly** on every workload they run, and the script fails if one of them stops agreeing. [`conformance/aot/`](../conformance/README.md) also compares the JIT and `--aot` with the VM, bit for bit, on 355 fixed programs and on random ones.

Engines: QuickJS-NG 0.18, Hermes (`-O`, the v0.13.0 release, which reports itself as 0.12.0), Node 22.22, Bun 1.5.

## 1. VM against other interpreters (no JIT)

| Workload | BloodJS VM | QuickJS-NG | Hermes | vs QuickJS | vs Hermes |
|---|---:|---:|---:|---:|---:|
| `step_50` | 3.38 | 9.42 | 7.73 | 2.79× | 2.29× |
| `step_500` | 30.98 | 111.63 | 77.78 | 3.60× | 2.51× |
| `step_5000` | 328.28 | 917.74 | 783.33 | 2.80× | 2.39× |
| `2000_homing_bullets` | 231.73 | 922.16 | 500.00 | 3.98× | 2.16× |
| `1000_boids_flocking` | 1,881.51 | 5,588.80 | 5,650.00 | 2.97× | 3.00× |
| `500_enemies_chase` | 34.75 | 137.65 | 91.67 | 3.96× | 2.64× |
| `5000_particles_pool` | 282.59 | 1,184.14 | 883.33 | 4.19× | 3.13× |
| `64_pvp_bots_ai` | 91.70 | 251.72 | 200.00 | 2.75× | 2.18× |
| `tail_soa_1000` | 36.08 | 95.50 | 67.78 | 2.65× | 1.88× |
| `ml_matmul_64` | 2,928.73 | 7,676.62 | 7,375.00 | 2.62× | 2.52× |
| `ml_mlp_softmax_128` | 92.30 | 238.07 | 189.58 | 2.58× | 2.05× |
| `audio_fm_synth_4096` | 267.31 | 590.80 | 333.33 | 2.21× | 1.25× |
| `image_sobel_128` | 693.48 | 2,524.71 | 1,527.78 | 3.64× | 2.20× |
| `physics_nbody_128` | 588.81 | 2,200.68 | 1,078.13 | 3.74× | 1.83× |
| `quant_blackscholes_4096` | 470.78 | 2,022.47 | 843.75 | 4.30× | 1.79× |
| `fib_28` | 3,281.15 | 21,186.10 | 18,500.00 | 6.46× | 5.64× |
| `sieve_10k` | 140.68 | 295.12 | 250.00 | 2.10× | 1.78× |
| `json_roundtrip_100` | 25.20 | 185.94 | 118.75 | 7.38× | 4.71× |
| `oop_gc_churn_500` | 24.23 | 114.91 | 132.81 | 4.74× | 5.48× |
| **Geomean** | | | | **3.45×** | **2.50×** |
| **Rows won** | | | | 19/19 | 19/19 |

### A big program

The programs above spend their time in a few loops. A large program often has none: it calls many functions of a line or two, which read variables of the function around them, on objects of many different layouts. `run_big_program.mjs` makes one with about 600 functions in 60 modules, each with its own object layout, and measures one frame of it:

| | One frame | vs QuickJS |
|---|---:|---:|
| BloodJS VM | 286 | 1.20× |
| QuickJS-NG | 344 | |

A second run gave 1.18×, and a Mac (M4 Max) 1.34×.

### A whole game tick

[`game_tick.js`](game_tick.js) runs a small game for 600 ticks: 150 walkers as class instances with states and targets, shots, a spatial grid of Maps, events, sorting, and text. It allocates as ordinary game scripts do. Medians of seven runs, in milliseconds:

| | Median tick | Slowest 1% |
|---|---:|---:|
| BloodJS VM | 0.74 | 1.03 |
| QuickJS-NG | 1.40 | 1.89 |

Node with its JIT takes 0.12. All three end with the same world.

## 2. JIT against V8 and JSC with their JITs on

| Workload | BloodJS JIT | JIT compile | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|---:|
| `step_50` | 0.38 | 806.93 | 2.76 | 1.79 | 7.26× | 4.71× |
| `step_500` | 3.62 | 262.35 | 25.62 | 18.03 | 7.08× | 4.98× |
| `step_5000` | 36.68 | 424.11 | 236.73 | 172.74 | 6.45× | 4.71× |
| `2000_homing_bullets` | 21.18 | 1,107.02 | 47.14 | 67.45 | 2.23× | 3.18× |
| `1000_boids_flocking` | 372.30 | 798.75 | 370.79 | 337.42 | 1.00× *(slower)* | 0.91× *(slower)* |
| `500_enemies_chase` | 4.89 | 1,263.85 | 9.07 | 14.87 | 1.85× | 3.04× |
| `5000_particles_pool` | 16.02 | 449.45 | 22.46 | 22.28 | 1.40× | 1.39× |
| `64_pvp_bots_ai` | 5.28 | 609.00 | 9.08 | 6.22 | 1.72× | 1.18× |
| `tail_soa_1000` | 4.66 | 304.48 | 10.88 | 9.77 | 2.33× | 2.10× |
| `ml_matmul_64` | 63.50 | 312.19 | 219.87 | 158.59 | 3.46× | 2.50× |
| `ml_mlp_softmax_128` | 5.37 | 655.69 | 8.06 | 6.14 | 1.50× | 1.14× |
| `audio_fm_synth_4096` | 39.49 | 283.53 | 102.42 | 109.85 | 2.59× | 2.78× |
| `image_sobel_128` | 24.11 | 455.65 | 50.12 | 52.44 | 2.08× | 2.18× |
| `physics_nbody_128` | 30.36 | 456.86 | 51.70 | 49.03 | 1.70× | 1.61× |
| `quant_blackscholes_4096` | 64.73 | 762.00 | 154.72 | 145.57 | 2.39× | 2.25× |
| `fib_28` | 73.50 | 51.66 | 2,485.33 | 1,292.70 | 33.81× | 17.59× |
| `sieve_10k` | 18.71 | 106.70 | 12.72 | 16.12 | 0.68× *(slower)* | 0.86× *(slower)* |
| **Geomean** | | | | | **2.69×** | **2.41×** |
| **Rows won** | | | | | 15/17 | 15/17 |

What to know before you quote these:

- **Most of the lead comes from SIMD.** Loops whose iterations don't depend on each other run four at a time, in 64-bit floats. V8 and JSC run one iteration at a time.
- **These are the kernels the JIT was built for.** It handles numeric loops over typed arrays. `json_roundtrip_100` and `oop_gc_churn_500` are missing because it can't compile them.
- **`fib_28` measures a shortcut.** For `f(n - 1) + f(n - 2)`, the JIT turns the second recursive call into a loop. Change the function to `f(n - 1) + f(n - 2) + 1` and the lead over Bun, about 18×, is gone: the JIT then takes 1,487 µs and Bun 1,256 µs.

## 3. AOT correctness

The [AOT conformance tests](../conformance/aot/program.test.mjs) compare native program output with Node and check refusal behavior.

## 4. Sandbox

One script, one async host call, a fresh VM each time, on the same thread with the Wasm module already compiled. BloodJS starts each VM in a Wasm instance it reuses. QuickJS-WASI creates a new Wasm instance for each VM.

| | BloodJS (Wasm) | QuickJS-WASI 3.6.2 | Ratio |
|---|---:|---:|---:|
| Node 22 | 0.203 ms | 0.579 ms | 2.9× |
| Bun 1.5 | 0.173 ms | 0.543 ms | 3.1× |

Each time is the median of five runs. The ratio of a run varies: 2.4× to 3.3× on Node and 2.8× to 4.5× on Bun. On a slower day, seven runs on Node gave 0.32 ms against 0.86 ms.

Starting an empty Worker takes about 25 ms on Node and 7 ms on Bun. If your sandbox starts one per script, that cost outweighs the choice of engine.

Native build, against the version before. Medians of five runs:

| | BloodJS 0.5.0 | BloodJS 0.4.0 | QuickJS-NG |
|---|---:|---:|---:|
| `Promise.all` fan-out, inside the VM | 11.3 µs | 7.0 µs | not measured |
| Suspend → bytes → restore → resume | 85 µs, 6,233 bytes | 55 µs, 5,219 bytes | not built in |
| Cold start, whole process (regex + Promise + JSON) | 1.1 ms | 1.0 ms | 1.4 ms |
| Fresh Wasm sandbox + one async host call, Node 22 | 0.20 ms | 0.14 ms | 0.58 ms (QuickJS-WASI) |

An empty process takes 0.8 ms of each cold start. Version 0.5.0 is slower than 0.4.0 here because it has more built-ins to set up and to save.

## Corrections

Earlier versions of this page and the v0.2.0 release notes made claims that didn't hold up:

- **"Exact numerical parity across all engines"** was false. The published VM gave a different result from Node on 14 of 19 workloads. That's now fixed and checked on every run.
- **Earlier JIT results** depended on templates that matched the benchmark's own variable names in `1000_boids_flocking`, `64_pvp_bots_ai`, and `tail_soa_1000`. Renaming a variable lost the speedup. The templates are gone. Without them, the JIT is about as fast as V8 on the first and 1.5× to 2.5× faster on the other two.
- **"58×", "189×", and "216×" faster than QuickJS-WASI** mostly measured starting a Worker for QuickJS and none for BloodJS.
- **"80.3× on 291 real scripts, 291/291 parity"** used private scripts and mock tools. Of the 291, 232 finished in both engines and matched. The other 59 failed in both and were counted as matches.
- **Psychoscript numbers** were removed, because nothing in this repo reproduces them.
- **The tables for 0.2.0 and 0.3.0** let each engine time different frames of the games, and some frames cost more than others. The `--aot` rows also started from other positions. Every engine now times the same frames. Those tables came from a Mac, so their numbers can't be compared with these.
- **"Hermes 0.13"**: the binary in that release reports version 0.12.0, so we name both.
- **Through 0.3.0**, `--aot` used 32-bit floats and could give different results from JavaScript. It now uses 64-bit floats.

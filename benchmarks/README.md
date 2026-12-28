# BloodJS benchmarks

Use Node 26.15.1 (V8 14.6.202.34-node.59) to drive the tools and check results.
All new V8 speed comparisons use **standalone d8 15.8.62** on Linux x86-64.
From the repository root:

```sh
node tools/check-node.mjs
D8=$(bash benchmarks/install-d8.sh) || exit 1
export D8
```

The installer verifies the official archive against its pinned SHA-256 before
extracting a fresh directory. CI caches only the zip by digest. Keep `d8`,
`snapshot_blob.bin` and `icudtl.dat` together; the runners verify all three
and check `version()`. A wrong installation fails. With `D8` unset or on other
platforms, multi-engine runs report the absence and omit V8 timings and ratios.
The Wasm comparison requires d8. Node never supplies a speed sample.
In new `results.json` artifacts, `oracle` identifies Node, `d8` records the
shell version and digest or the reason for absence, and `engines.d8` holds
the timings. Pulse host benchmarks have their own runtime requirements.

The published tables and checked-in `results.json` are historical. The tables were measured on 25 December 2026 with `bloodjs` 0.5.0 and `bloodjs-jit` 0.4.0, on rented Linux x86-64 machines (4 cores of an AMD EPYC). Their Node 22.22 columns use V8 12.4. Times are in **µs**, lower is faster. A ratio below 1 means BloodJS was slower.

The machines are shared, so ratios move with what else runs on them. For table 1, a second run gave 3.14× against QuickJS instead of 3.45×. A run while the machine was busy gave 5.36×, which we don't use.

The [Benchmarks workflow](../.github/workflows/bench.yml) runs on GitHub's own shared machines, and their speed changes from run to run. Its numbers are not comparable with the ones here or with earlier ones; only the engines within one of its runs can be compared.

| Script | What it measures |
|---|---|
| `node benchmarks/run_compare.mjs --passes 6` | Tables 1 to 3. Writes [`results.json`](results.json). |
| `node benchmarks/call_tiers.mjs VM,./bloodjs,--jitless,--jit-stats Native,./bloodjs,--jit-stats` | One million method calls. Rotate fresh processes, time the guest, and check the result and tier counters on every run. Includes compilation during the measured loop. |
| `node benchmarks/general_tiers.mjs ./bloodjs` | All 28 ordinary programs against d8 and the interpreter. Reports medians, the geometric mean of time ratios and per-program JIT coverage. Includes fallbacks. |
| `node benchmarks/general_tiers.mjs ./bloodjs benchmarks/json_parse.js` | Parse records, nested values, numbers, escaped Unicode strings, and records with a reviver. Each process serializes its inputs once before warmup. Each timed call parses one string and reads part of the result. |
| `node benchmarks/run_general.mjs` | [Ordinary programs](#ordinary-programs), against QuickJS-NG. |
| `node benchmarks/run_big_program.mjs` | [A big program](#a-big-program) of many small functions, against QuickJS-NG. |
| `bloodjs --max-steps 2000000000 benchmarks/game_tick.js`, and the same file in `qjs` | [A whole game tick](#a-whole-game-tick), against QuickJS-NG. |
| `node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]` | Sandbox start-up and one host call, against QuickJS-WASI. |
| `node benchmarks/run_wasm_aot.mjs` | Table 5. |
| `node benchmarks/run_cold_start.mjs` | Cold start of the native binary. |
| `bloodjs --quick --suite sandbox` | `Promise.all` fan-out and snapshot round trip. |

These are small synthetic loops written for this project, not an industry benchmark. Measure your own workload before you choose an engine.

### Comparing the script tiers

`node benchmarks/general_tiers.mjs ./bloodjs` times d8, the interpreter and the native CLI. The default is 20 warmups followed by 21 timed calls per program and engine. The runner checks every return value, including warmup, against an untimed Node run. It records each program's median in milliseconds and prints a JSON summary with the number of calls checked, the time ratios and the JIT counters.

Use `WARMUPS` and `SAMPLES` to change the interval counts. With `BATCH=8`, each interval includes eight calls and the stores of their results. The reported time is per call. Keep the single-call and batched numbers separate because batching changes the warmup and what the timer covers.

An optional second path supplies a different script suite. For example, run `node benchmarks/general_tiers.mjs ./bloodjs ./embedded.js` with the output of Pulse's embedded-module exporter. The suite defines `now()`, `say()` and `T.name = ...` for each zero-argument workload returning a primitive value. It must skip its own driver when `ONLY` is `"__none__"`. Loading the program is outside the timed intervals.

Set `BASELINE` to a second BloodJS executable to time it alongside the available engines. To measure allocation removal, build the two revisions with the same flags and run

```sh
BASELINE=./before WARMUPS=40 SAMPLES=31 node benchmarks/general_tiers.mjs ./after benchmarks/temporary_values.js
```

Five programs exercise short-lived records, tuples, inlined updates and rest arguments. The escaping records control publishes the objects and requires real storage. Keep this targeted suite separate from the 28 general programs. In the JSON, `beforeOverNative` above 1 means a speedup and `nativeOverV8` below 1 means BloodJS was faster. The CLI runs with `--unlimited`. The JIT counters include both warmup and measurement. A loop hit or a whole-function entry shows that some compiled code ran, without measuring how much time the program spent in it.

## How the engines are compared

The BloodJS VM and all other engines run the same file, [`zomi_workloads.js`](zomi_workloads.js), unchanged. The JIT and `--aot` rows come from benchmark programs of their own, which run the same kernels from the same start. The engines take turns for several passes (six for the tables below), and each row keeps its fastest pass, which filters out other load on the machine.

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

### Ordinary programs

The workloads above are mostly game and number code, and the engine was tuned on them. [`general.js`](general.js) has 28 small programs of other kinds:

| Program | BloodJS VM | QuickJS-NG | vs QuickJS |
|---|---:|---:|---:|
| `binary_trees` | 922 | 1291 | 1.40× |
| `nqueens` | 73 | 165 | 2.25× |
| `mandelbrot` | 730 | 2071 | 2.84× |
| `spectral_norm` | 1108 | 1019 | 0.92× *(slower)* |
| `fannkuch` | 779 | 1351 | 1.73× |
| `levenshtein` | 604 | 1022 | 1.69× |
| `word_count_map` | 868 | 1106 | 1.27× |
| `object_dictionary` | 770 | 784 | 1.02× |
| `classes_and_methods` | 764 | 807 | 1.06× |
| `closures_compose` | 934 | 1010 | 1.08× |
| `sort_records` | 449 | 850 | 1.89× |
| `quicksort_ints` | 1609 | 1837 | 1.14× |
| `tokenizer` | 118 | 248 | 2.11× |
| `expression_parser` | 464 | 699 | 1.51× |
| `string_build` | 201 | 780 | 3.88× |
| `regex_scan` | 46 | 57 | 1.25× |
| `generators` | 203 | 369 | 1.82× |
| `destructure_spread` | 296 | 1440 | 4.86× |
| `functional_chain` | 167 | 427 | 2.56× |
| `crc32` | 229 | 387 | 1.69× |
| `game_of_life` | 1029 | 1955 | 1.90× |
| `heap_queue` | 950 | 1428 | 1.50× |
| `tak` | 190 | 179 | 0.94× *(slower)* |
| `collatz` | 1256 | 1256 | 1.00× *(slower)* |
| `matmul_nested_arrays` | 290 | 303 | 1.04× |
| `exceptions` | 111 | 308 | 2.77× |
| `linked_list` | 297 | 724 | 2.44× |
| `vm_interpreter` | 502 | 714 | 1.42× |
| **Geomean** | | | **1.65×** |
| **Rows won** | | | 25/28 |

Two more runs gave geomeans of 1.63× and 1.65×. On a Mac (M4 Max), the same script gives 2.08×.

The first time we measured these programs, the geomean was 1.08× on Linux x86-64. Since then we have looked for slow spots in them and sped those up, so expect less of a gain on your own code. Not everything got faster: `spectral_norm` takes about 17% longer than it did.

Hermes is missing because the release we use cannot run `general.js`. We left out a 29th program, which fills and searches a `Set`, because QuickJS-NG was about 50× slower on it, which would have raised the geomean by itself.

### A big program

The programs above spend their time in a few loops. A large program often has none: it calls many functions of a line or two, which read variables of the function around them, on objects of many different layouts. `run_big_program.mjs` makes one with about 600 functions in 60 modules, each with its own object layout, and measures one frame of it:

| | One frame | vs QuickJS |
|---|---:|---:|
| BloodJS VM | 286 | 1.20× |
| QuickJS-NG | 344 | |

A second run gave 1.18×, and a Mac (M4 Max) 1.34×. Here the cost of a call counts most, and the work that made the programs above faster helps little: before it, the ratio was 1.16× on Linux.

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

## 3. `--aot` against V8 and JSC with their JITs on

Like the JIT, `--aot` computes in 64-bit floats and runs independent loops four iterations at a time.

| Workload | BloodJS `--aot` | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|
| `step_50` | 0.26 | 2.76 | 1.79 | 10.62× | 6.88× |
| `step_500` | 2.39 | 25.62 | 18.03 | 10.72× | 7.54× |
| `step_5000` | 25.18 | 236.73 | 172.74 | 9.40× | 6.86× |
| `2000_homing_bullets` | 12.08 | 47.14 | 67.45 | 3.90× | 5.58× |
| `1000_boids_flocking` | 255.69 | 370.79 | 337.42 | 1.45× | 1.32× |
| `500_enemies_chase` | 7.35 | 9.07 | 14.87 | 1.23× | 2.02× |
| `5000_particles_pool` | 12.22 | 22.46 | 22.28 | 1.84× | 1.82× |
| `64_pvp_bots_ai` | 3.97 | 9.08 | 6.22 | 2.29× | 1.57× |
| `tail_soa_1000` | 3.28 | 10.88 | 9.77 | 3.32× | 2.98× |
| **Geomean** | | | | **3.61×** | **3.29×** |
| **Rows won** | | | | 9/9 | 9/9 |

Up to 0.3.0, `--aot` computed in 32-bit floats and could give different results from JavaScript.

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

## 5. `--aot` compiled to Wasm

The historical table used one Node 22 process. The current script runs both Wasm and JavaScript inside one standalone d8 process. Both scores after 5 frames must match Node's result.

| Workload | V8 JIT | Wasm `--aot` | Ratio |
|---|---:|---:|---:|
| `step_50` | 2.63 | 0.65 | 4.03× |
| `step_500` | 45.16 | 8.03 | 5.63× |
| `step_5000` | 234.35 | 58.03 | 4.04× |
| `2000_homing_bullets` | 71.26 | 32.72 | 2.18× |
| `1000_boids_flocking` | 607.53 | 502.29 | 1.21× |
| `500_enemies_chase` | 9.51 | 8.42 | 1.13× |
| `5000_particles_pool` | 37.65 | 18.79 | 2.00× |
| `64_pvp_bots_ai` | 12.99 | 8.80 | 1.48× |
| `tail_soa_1000` | 13.77 | 6.78 | 2.03× |
| **Geomean** | | | **2.28×** |
| **Rows won** | | | 9/9 |

[`cf-worker/`](../cf-worker/) runs the same comparison inside Cloudflare Workers. We haven't published numbers from there.

## Corrections

Earlier versions of this page and the v0.2.0 release notes made claims that didn't hold up:

- **"Exact numerical parity across all engines"** was false. The published VM gave a different result from Node on 14 of 19 workloads. That's now fixed and checked on every run.
- **"17/17 against V8"** depended on JIT and AOT templates that matched the benchmark's own variable names in `1000_boids_flocking`, `64_pvp_bots_ai`, and `tail_soa_1000`. Renaming a variable lost the speedup. The templates are gone. Without them, the JIT is about as fast as V8 on the first and 1.5× to 2.5× faster on the other two.
- **"58×", "189×", and "216×" faster than QuickJS-WASI** mostly measured starting a Worker for QuickJS and none for BloodJS.
- **"80.3× on 291 real scripts, 291/291 parity"** used private scripts and mock tools. Of the 291, 232 finished in both engines and matched. The other 59 failed in both and were counted as matches.
- **Psychoscript numbers** were removed, because nothing in this repo reproduces them.
- **The tables for 0.2.0 and 0.3.0** let each engine time different frames of the games, and some frames cost more than others. The `--aot` rows also started from other positions. Every engine now times the same frames. Those tables came from a Mac, so their numbers can't be compared with these.
- **"Hermes 0.13"**: the binary in that release reports version 0.12.0, so we name both.
- **`--aot` "7.2× faster than V8"** (0.3.0) was measured with 32-bit math that could change results. The exact compiler is 3.6× faster on the machine above.

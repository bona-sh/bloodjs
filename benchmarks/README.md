# BloodJS benchmarks

Unless a table says otherwise, everything here was measured on a rented Linux x86-64 machine (4 cores of an AMD EPYC 9355P), with `bloodjs` 0.4.0 and `bloodjs-jit` 0.3.0. The tables for the `main` branch are marked: they come from machines of the same kind, on 25 December 2026, with the engine of commit `20010ea`. Every table has a script that reproduces it. Times are in **µs**, lower is faster. A ratio below 1 means BloodJS was slower. A second machine of the same kind gave ratios within 8% on every geomean in tables 1 to 3.

| Script | What it measures |
|---|---|
| `node benchmarks/run_compare.mjs --passes 6` | Tables 1 to 3. Writes [`results.json`](results.json). |
| `node benchmarks/run_general.mjs` | [Ordinary programs](#ordinary-programs), against QuickJS-NG. |
| `node benchmarks/run_big_program.mjs` | [A big program](#a-big-program) of many small functions, against QuickJS-NG. |
| `node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]` | Sandbox start-up and one host call, against QuickJS-WASI. |
| `node benchmarks/run_wasm_aot.mjs` | Table 5. |
| `node benchmarks/run_cold_start.mjs` | Cold start of the native binary. |
| `bloodjs --quick --suite sandbox` | `Promise.all` fan-out and snapshot round trip. |

These are small synthetic loops written for this project, not an industry benchmark. Measure your own workload before you choose an engine.

## How the engines are compared

The BloodJS VM and all other engines run the same file, [`zomi_workloads.js`](zomi_workloads.js), unchanged. The JIT and `--aot` rows come from benchmark programs of their own, which run the same kernels from the same start. The engines take turns for several passes (six for the tables below), and each row keeps its fastest pass, which filters out other load on the machine.

The first nine workloads are games that change as they run, and some frames cost more than others. So every engine times the same ones: the first 60, 300, or 600 frames of a fresh game, again and again.

After 60 frames, each run reports a score and a checksum of its state. The BloodJS VM, JIT, and `--aot`, QuickJS-NG, Hermes, JSC, Node, and Bun agree **exactly** on every workload they run, and the script fails if one of them stops agreeing. [`conformance/aot/`](../conformance/README.md) also compares the JIT and `--aot` with the VM, bit for bit, on 355 fixed programs and on random ones.

Engines: QuickJS-NG 0.18, Hermes (`-O`, the v0.13.0 release, which reports itself as 0.12.0), Node 22.22, Bun 1.5.

## 1. VM against other interpreters (no JIT)

| Workload | BloodJS VM | QuickJS-NG | Hermes | vs QuickJS | vs Hermes |
|---|---:|---:|---:|---:|---:|
| `step_50` | 8.50 | 12.59 | 10.42 | 1.48× | 1.23× |
| `step_500` | 95.00 | 130.97 | 108.33 | 1.38× | 1.14× |
| `step_5000` | 983.33 | 1,399.15 | 1,066.67 | 1.42× | 1.08× |
| `2000_homing_bullets` | 600.00 | 1,232.39 | 633.33 | 2.05× | 1.06× |
| `1000_boids_flocking` | 4,583.33 | 7,237.15 | 7,816.67 | 1.58× | 1.71× |
| `500_enemies_chase` | 100.00 | 192.97 | 121.67 | 1.93× | 1.22× |
| `5000_particles_pool` | 1,066.67 | 1,572.50 | 1,250.00 | 1.47× | 1.17× |
| `64_pvp_bots_ai` | 273.33 | 313.03 | 283.33 | 1.15× | 1.04× |
| `tail_soa_1000` | 93.33 | 138.87 | 85.00 | 1.49× | 0.91× *(slower)* |
| `ml_matmul_64` | 10,583.33 | 11,846.39 | 8,500.00 | 1.12× | 0.80× *(slower)* |
| `ml_mlp_softmax_128` | 350.00 | 346.02 | 231.25 | 0.99× *(slower)* | 0.66× *(slower)* |
| `audio_fm_synth_4096` | 460.94 | 711.77 | 432.29 | 1.54× | 0.94× *(slower)* |
| `image_sobel_128` | 2,000.00 | 3,263.27 | 2,208.33 | 1.63× | 1.10× |
| `physics_nbody_128` | 1,500.00 | 2,726.54 | 1,416.67 | 1.82× | 0.94× *(slower)* |
| `quant_blackscholes_4096` | 958.33 | 2,699.44 | 1,104.17 | 2.82× | 1.15× |
| `fib_28` | 11,000.00 | 28,226.71 | 19,250.00 | 2.57× | 1.75× |
| `sieve_10k` | 550.00 | 459.14 | 368.75 | 0.83× *(slower)* | 0.67× *(slower)* |
| `json_roundtrip_100` | 40.63 | 262.25 | 153.13 | 6.45× | 3.77× |
| `oop_gc_churn_500` | 100.00 | 164.38 | 150.00 | 1.64× | 1.50× |
| **Geomean** | | | | **1.66×** | **1.15×** |
| **Rows won** | | | | 17/19 | 13/19 |

### The `main` branch

The same workloads and script with the engine of the `main` branch, on Linux x86-64, four passes:

| Workload | BloodJS VM | vs QuickJS |
|---|---:|---:|
| `step_50` | 3.13 | 2.70× |
| `step_500` | 29.04 | 2.90× |
| `step_5000` | 297.80 | 2.85× |
| `2000_homing_bullets` | 201.80 | 3.68× |
| `1000_boids_flocking` | 1,677.76 | 2.54× |
| `500_enemies_chase` | 32.52 | 3.61× |
| `5000_particles_pool` | 264.53 | 3.77× |
| `64_pvp_bots_ai` | 66.18 | 2.91× |
| `tail_soa_1000` | 31.07 | 2.36× |
| `ml_matmul_64` | 2,390.95 | 2.42× |
| `ml_mlp_softmax_128` | 82.36 | 2.31× |
| `audio_fm_synth_4096` | 237.42 | 1.90× |
| `image_sobel_128` | 589.52 | 3.33× |
| `physics_nbody_128` | 484.72 | 2.96× |
| `quant_blackscholes_4096` | 420.08 | 3.40× |
| `fib_28` | 2,770.60 | 6.06× |
| `sieve_10k` | 116.98 | 2.20× |
| `json_roundtrip_100` | 20.76 | 7.02× |
| `oop_gc_churn_500` | 21.50 | 4.21× |
| **Geomean** | | **3.14×** |
| **Rows won** | | 19/19 |

### Ordinary programs

The workloads above are mostly game and number code, and the engine was tuned on them. [`general.js`](general.js) has 28 small programs of other kinds. With the `main` branch, on Linux x86-64:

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

The programs above spend their time in a few loops. A large program often has none: it calls many functions of a line or two, which read variables of the function around them, on objects of many different layouts. `run_big_program.mjs` makes one with about 600 functions in 60 modules, each with its own object layout, and measures one frame of it. With the `main` branch, on Linux x86-64:

| | One frame | vs QuickJS |
|---|---:|---:|
| BloodJS VM | 286 | 1.20× |
| QuickJS-NG | 344 | |

A second run gave 1.18×, and a Mac (M4 Max) 1.34×. Here the cost of a call counts most, and the work that made the programs above faster helps little: before it, the ratio was 1.16× on Linux.

## 2. JIT against V8 and JSC with their JITs on

| Workload | BloodJS JIT | JIT compile | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|---:|
| `step_50` | 0.48 | 728.33 | 3.05 | 2.42 | 6.35× | 5.04× |
| `step_500` | 4.55 | 337.37 | 32.54 | 21.33 | 7.15× | 4.69× |
| `step_5000` | 44.64 | 361.33 | 284.51 | 226.33 | 6.37× | 5.07× |
| `2000_homing_bullets` | 26.56 | 1,055.71 | 66.42 | 87.46 | 2.50× | 3.29× |
| `1000_boids_flocking` | 475.21 | 997.51 | 464.54 | 420.27 | 0.98× *(slower)* | 0.88× *(slower)* |
| `500_enemies_chase` | 5.93 | 1,024.20 | 13.51 | 17.07 | 2.28× | 2.88× |
| `5000_particles_pool` | 21.26 | 479.48 | 38.25 | 25.49 | 1.80× | 1.20× |
| `64_pvp_bots_ai` | 7.65 | 622.48 | 11.12 | 7.47 | 1.45× | 0.98× *(slower)* |
| `tail_soa_1000` | 5.96 | 350.90 | 15.17 | 11.62 | 2.55× | 1.95× |
| `ml_matmul_64` | 86.87 | 324.50 | 326.11 | 211.20 | 3.75× | 2.43× |
| `ml_mlp_softmax_128` | 6.50 | 679.93 | 12.69 | 7.97 | 1.95× | 1.23× |
| `audio_fm_synth_4096` | 48.69 | 381.43 | 141.01 | 135.75 | 2.90× | 2.79× |
| `image_sobel_128` | 28.25 | 413.11 | 74.93 | 67.39 | 2.65× | 2.39× |
| `physics_nbody_128` | 39.36 | 657.43 | 66.60 | 59.73 | 1.69× | 1.52× |
| `quant_blackscholes_4096` | 79.86 | 835.19 | 221.72 | 182.94 | 2.78× | 2.29× |
| `fib_28` | 148.68 | 41.19 | 2,980.46 | 1,731.48 | 20.05× | 11.65× |
| `sieve_10k` | 26.48 | 89.65 | 15.12 | 11.22 | 0.57× *(slower)* | 0.42× *(slower)* |
| **Geomean** | | | | | **2.77×** | **2.22×** |
| **Rows won** | | | | | 15/17 | 14/17 |

What to know before you quote these:

- **Most of the lead comes from SIMD.** Loops whose iterations don't depend on each other run four at a time, in 64-bit floats. V8 and JSC run one iteration at a time.
- **These are the kernels the JIT was built for.** It handles numeric loops over typed arrays. `json_roundtrip_100` and `oop_gc_churn_500` are missing because it can't compile them.
- **`fib_28` measures a shortcut.** For `f(n - 1) + f(n - 2)`, the JIT turns the second recursive call into a loop. Change the function to `f(n - 1) + f(n - 2) + 1` and the lead over Bun drops from about 12× to 1.1×.

## 3. `--aot` against V8 and JSC with their JITs on

Like the JIT, `--aot` computes in 64-bit floats and runs independent loops four iterations at a time.

| Workload | BloodJS `--aot` | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|
| `step_50` | 0.30 | 3.05 | 2.42 | 10.17× | 8.07× |
| `step_500` | 2.92 | 32.54 | 21.33 | 11.14× | 7.30× |
| `step_5000` | 29.07 | 284.51 | 226.33 | 9.79× | 7.79× |
| `2000_homing_bullets` | 15.20 | 66.42 | 87.46 | 4.37× | 5.75× |
| `1000_boids_flocking` | 350.79 | 464.54 | 420.27 | 1.32× | 1.20× |
| `500_enemies_chase` | 9.44 | 13.51 | 17.07 | 1.43× | 1.81× |
| `5000_particles_pool` | 17.01 | 38.25 | 25.49 | 2.25× | 1.50× |
| `64_pvp_bots_ai` | 6.61 | 11.12 | 7.47 | 1.68× | 1.13× |
| `tail_soa_1000` | 4.07 | 15.17 | 11.62 | 3.73× | 2.86× |
| **Geomean** | | | | **3.70×** | **3.12×** |
| **Rows won** | | | | 9/9 | 9/9 |

Up to 0.3.0, `--aot` computed in 32-bit floats and could give different results from JavaScript.

## 4. Sandbox

One script, one async host call, a fresh VM each time, on the same thread with the Wasm module already compiled. BloodJS starts each VM in a Wasm instance it reuses. QuickJS-WASI creates a new Wasm instance for each VM.

| | BloodJS (Wasm) | QuickJS-WASI 3.6.2 | Ratio |
|---|---:|---:|---:|
| Node 22 | 0.204 ms | 0.671 ms | 3.3× |
| Bun 1.5 | 0.133 ms | 0.948 ms | 7.1× |

Each time is the fastest of five runs. The ratio varies: 3.1× to 4.2× on Node and 4.9× to 7.1× on Bun.

Starting an empty Worker takes about 35 ms on Node and 10 ms on Bun. If your sandbox starts one per script, that cost outweighs the choice of engine.

Native build:

| | BloodJS |
|---|---:|
| `Promise.all` fan-out, inside the VM | 6.8 µs |
| Suspend → bytes → restore → resume | 50 µs, 5,219 bytes |
| Cold start, whole process (regex + Promise + JSON) | 2.1 ms (QuickJS-NG: 2.3 ms; an empty process: 1.6 ms) |

The `main` branch has more built-ins to set up and to save than 0.4.0. Medians of seven rounds on another Linux x86-64 machine, which was slower that day, so only compare within a row:

| | BloodJS `main` | BloodJS 0.4.0 | QuickJS |
|---|---:|---:|---:|
| Fresh sandbox + one async host call, Node 22 | 0.32 ms | 0.24 ms | 0.86 ms |
| Cold start, whole process | 2.4 ms | 2.5 ms | 2.7 ms |
| Suspend → bytes → restore → resume (fastest of each round) | 114 µs, 6,233 bytes | 73 µs, 5,219 bytes | not built in |

## 5. `--aot` compiled to Wasm

This compares AOT kernels inside the Wasm module with the same JavaScript run directly by V8, both in one Node process. Scores after 5 frames must be identical, or the script fails.

| Workload | V8 JIT | Wasm `--aot` | Ratio |
|---|---:|---:|---:|
| `step_50` | 3.70 | 0.65 | 5.69× |
| `step_500` | 35.87 | 5.65 | 6.35× |
| `step_5000` | 355.54 | 63.15 | 5.63× |
| `2000_homing_bullets` | 73.05 | 36.85 | 1.98× |
| `1000_boids_flocking` | 537.17 | 441.66 | 1.22× |
| `500_enemies_chase` | 15.35 | 12.15 | 1.26× |
| `5000_particles_pool` | 54.36 | 25.84 | 2.10× |
| `64_pvp_bots_ai` | 15.51 | 10.17 | 1.53× |
| `tail_soa_1000` | 16.80 | 8.22 | 2.04× |
| **Geomean** | | | **2.52×** |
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
- **`--aot` "7.2× faster than V8"** (0.3.0) was measured with 32-bit math that could change results. The exact compiler is 3.7× faster on the machine above.

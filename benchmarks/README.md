# BloodJS benchmarks

Everything here was measured on one Apple Silicon Mac (`darwin-arm64`), and every table has a script that reproduces it. Times are medians in **µs**, lower is faster. A ratio below 1 means BloodJS was slower.

| Script | What it measures |
|---|---|
| `node benchmarks/run_compare.mjs --passes 3` | Tables 1 and 2. Writes [`results.json`](results.json). |
| `node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]` | Sandbox start-up and one host call, against QuickJS-WASI. |
| `node benchmarks/run_wasm_aot.mjs` | Table 4. |
| `bloodjs --quick --suite sandbox` | `Promise.all` fan-out and snapshot round trip. |

These are small synthetic loops written for this project, not an industry benchmark. Measure your own workload before you choose an engine.

## How the engines are compared

Every engine runs the same file, [`zomi_workloads.js`](zomi_workloads.js), unchanged. The engines take turns for three passes, and each row keeps its fastest pass, which filters out other load on the machine.

After 60 frames, each run reports a score and a checksum of its state. The BloodJS VM, QuickJS-NG, Hermes, JSC, Node, and Bun agree **exactly** on all 19 workloads, and the script fails if an interpreter stops agreeing.

The JIT's kernel mode and `--aot` do **not** match exactly. They compute in 32-bit floats where JavaScript uses 64-bit, and the difference grows in chaotic simulations. `--aot` can also change the meaning of code that isn't a simple loop over entities ([details](../README.md#built-for-game-engines-vm-aot-and-jit)). After 60 frames, 14 of 17 JIT rows differ from Node: by 2.7% for `1000_boids_flocking`, 0.4% for `5000_particles_pool`, and less than 0.002% for the rest.

These tables were measured just before the last fixes in 0.3.0. Comparing the builds before and after those fixes, the VM became about 2% slower (so roughly 1.98× against QuickJS-NG, 1.44× against Hermes, and 2.09× against JSC) and the JIT didn't change.

Engines: QuickJS-NG 0.18, Hermes 0.12 (`-O`), JSC with its JIT turned off, Node 22.22, Bun 1.5.

## 1. VM against other interpreters (no JIT)

| Workload | BloodJS VM | QuickJS-NG | Hermes | JSC (no JIT) | vs QuickJS | vs Hermes | vs JSC |
|---|---:|---:|---:|---:|---:|---:|---:|
| `step_50` | 4.30 | 7.70 | 6.25 | 10.63 | 1.79× | 1.45× | 2.47× |
| `step_500` | 42.97 | 77.15 | 63.54 | 104.22 | 1.80× | 1.48× | 2.43× |
| `step_5000` | 425.00 | 773.06 | 625.00 | 993.75 | 1.82× | 1.47× | 2.34× |
| `2000_homing_bullets` | 294.64 | 664.75 | 445.31 | 803.12 | 2.26× | 1.51× | 2.73× |
| `1000_boids_flocking` | 1,906.25 | 4,434.07 | 4,833.33 | 4,281.43 | 2.33× | 2.54× | 2.25× |
| `500_enemies_chase` | 53.13 | 93.74 | 76.39 | 133.50 | 1.76× | 1.44× | 2.51× |
| `5000_particles_pool` | 515.63 | 943.33 | 770.83 | 1,588.75 | 1.83× | 1.49× | 3.08× |
| `64_pvp_bots_ai` | 102.43 | 213.95 | 158.85 | 208.49 | 2.09× | 1.55× | 2.04× |
| `tail_soa_1000` | 46.88 | 69.49 | 56.25 | 92.89 | 1.48× | 1.20× | 1.98× |
| `ml_matmul_64` | 4,437.50 | 6,784.58 | 5,083.33 | 11,427.50 | 1.53× | 1.15× | 2.58× |
| `ml_mlp_softmax_128` | 129.17 | 215.90 | 152.08 | 356.25 | 1.67× | 1.18× | 2.76× |
| `audio_fm_synth_4096` | 269.53 | 432.65 | 234.38 | 478.59 | 1.61× | 0.87× *(slower)* | 1.78× |
| `image_sobel_128` | 1,041.67 | 2,395.10 | 1,354.17 | 3,490.83 | 2.30× | 1.30× | 3.35× |
| `physics_nbody_128` | 921.88 | 1,622.95 | 906.25 | 2,380.00 | 1.76× | 0.98× *(slower)* | 2.58× |
| `quant_blackscholes_4096` | 625.00 | 1,413.83 | 718.75 | 1,516.67 | 2.26× | 1.15× | 2.43× |
| `fib_28` | 5,937.50 | 15,646.25 | 12,200.00 | 15,105.00 | 2.64× | 2.05× | 2.54× |
| `sieve_10k` | 235.71 | 304.36 | 215.63 | 240.17 | 1.29× | 0.91× *(slower)* | 1.02× |
| `json_roundtrip_100` | 18.75 | 131.38 | 79.17 | 15.18 | 7.01× | 4.22× | 0.81× *(slower)* |
| `oop_gc_churn_500` | 38.75 | 87.53 | 87.50 | 48.87 | 2.26× | 2.26× | 1.26× |
| **Geomean** | | | | | **2.02×** | **1.47×** | **2.14×** |
| **Rows won** | | | | | 19/19 | 16/19 | 18/19 |

## 2. ARM64 JIT and `--aot` against V8 and JSC with their JITs on

| Workload | BloodJS JIT | JIT compile | BloodJS `--aot` | Node V8 | Bun JSC | JIT vs V8 | JIT vs Bun |
|---|---:|---:|---:|---:|---:|---:|---:|
| `step_50` | 0.08 | 109.83 | 0.08 | 1.72 | 1.19 | 21.50× | 14.87× |
| `step_500` | 0.69 | 18.83 | 0.83 | 17.42 | 12.01 | 25.25× | 17.41× |
| `step_5000` | 6.92 | 20.79 | 8.29 | 169.89 | 121.08 | 24.55× | 17.50× |
| `2000_homing_bullets` | 6.39 | 106.92 | 5.08 | 39.93 | 58.72 | 6.25× | 9.19× |
| `1000_boids_flocking` | 380.88 | 84.17 | 153.08 | 301.94 | 332.15 | 0.79× *(slower)* | 0.87× *(slower)* |
| `500_enemies_chase` | 1.33 | 100.75 | 1.25 | 4.85 | 6.29 | 3.65× | 4.73× |
| `5000_particles_pool` | 9.45 | 52.17 | 6.67 | 18.50 | 11.97 | 1.96× | 1.27× |
| `64_pvp_bots_ai` | 9.18 | 68.54 | 1.63 | 5.96 | 4.53 | 0.65× *(slower)* | 0.49× *(slower)* |
| `tail_soa_1000` | 0.78 | 27.79 | 0.79 | 7.50 | 3.06 | 9.62× | 3.92× |
| `ml_matmul_64` | 26.10 | 33.54 | – | 195.08 | 132.47 | 7.47× | 5.08× |
| `ml_mlp_softmax_128` | 1.16 | 57.17 | – | 7.45 | 5.59 | 6.42× | 4.82× |
| `audio_fm_synth_4096` | 6.33 | 23.67 | – | 77.73 | 34.00 | 12.28× | 5.37× |
| `image_sobel_128` | 8.97 | 50.33 | – | 33.95 | 31.50 | 3.78× | 3.51× |
| `physics_nbody_128` | 7.52 | 53.54 | – | 27.85 | 30.16 | 3.70× | 4.01× |
| `quant_blackscholes_4096` | 15.84 | 47.00 | – | 111.81 | 71.93 | 7.06× | 4.54× |
| `fib_28` | 75.50 | 11.88 | – | 1,713.49 | 1,084.40 | 22.70× | 14.36× |
| `sieve_10k` | 2.02 | 17.75 | – | 10.29 | 8.87 | 5.09× | 4.39× |
| **Geomean** | | | | | | **6.06×** | **4.65×** |
| **Rows won** | | | | | | 15/17 | 15/17 |

`--aot` is 7.22× faster than V8 and 5.82× faster than Bun by geomean on the nine kernels it was run on (9/9 rows won against each).

What to know before you quote these:

- **Part of the lead is 32-bit math.** Four floats fit in a NEON register, and V8 has to follow JavaScript's 64-bit rules.
- **These are the kernels the JIT was built for.** It handles numeric loops over typed arrays. `json_roundtrip_100` and `oop_gc_churn_500` are missing because it can't compile them.
- **`fib_28` measures a shortcut.** For `f(n - 1) + f(n - 2)`, the JIT turns the second recursive call into a loop. Change the function to `f(n - 1) + f(n - 2) + 1` and the lead over Bun drops from about 13× to 1.4×.

## 3. Sandbox

One script, one async host call, a fresh VM each time, on the same thread with the Wasm module already compiled:

| | BloodJS (npm Wasm) | QuickJS-WASI | Ratio |
|---|---:|---:|---:|
| Node 22 | 0.110 ms | 0.427 ms | 3.9× |
| Bun 1.5 | 0.082 ms | 0.417 ms | 5.1× |

Starting an empty Worker takes about 16 ms on Node and 4 ms on Bun. If your sandbox starts one per script, that cost outweighs the choice of engine.

Native build:

| | BloodJS |
|---|---:|
| `Promise.all` fan-out, inside the VM | 3.7 µs |
| Suspend → bytes → restore → resume | 38 µs, 5,017 bytes |
| Cold start, whole process (regex + Promise + JSON) | 1.64 ms (QuickJS-NG: 2.02 ms; an empty process: 1.04 ms) |

## 4. `--aot` compiled to Wasm SIMD128

This compares AOT kernels inside the Wasm module with the same JavaScript run directly by V8, both in one Node process. The kernels use 32-bit floats here too. Scores after 5 frames match to within 0.05.

| Workload | V8 JIT | Wasm `--aot` | Ratio |
|---|---:|---:|---:|
| `step_50` | 1.81 | 0.13 | 13.6× |
| `step_500` | 18.73 | 1.27 | 14.7× |
| `step_5000` | 179.60 | 12.84 | 14.0× |
| `2000_homing_bullets` | 42.10 | 8.37 | 5.0× |
| `1000_boids_flocking` | 341.33 | 213.97 | 1.6× |
| `500_enemies_chase` | 5.79 | 1.60 | 3.6× |
| `5000_particles_pool` | 28.44 | 9.18 | 3.1× |
| `64_pvp_bots_ai` | 7.74 | 1.90 | 4.1× |
| `tail_soa_1000` | 7.92 | 1.05 | 7.5× |
| **Geomean** | | | **5.8×** |

[`cf-worker/`](../cf-worker/) runs the same comparison inside Cloudflare Workers. We haven't published numbers from there.

## Corrections

Earlier versions of this page and the v0.2.0 release notes made claims that didn't hold up:

- **"Exact numerical parity across all engines"** was false. The published VM gave a different result from Node on 14 of 19 workloads. That's now fixed and checked on every run.
- **"17/17 against V8"** depended on JIT and AOT templates that matched the benchmark's own variable names in `1000_boids_flocking`, `64_pvp_bots_ai`, and `tail_soa_1000`. Renaming a variable lost the speedup. The templates are gone, and with the JIT the first two rows now lose to V8 (`--aot` still wins them).
- **"58×", "189×", and "216×" faster than QuickJS-WASI** mostly measured starting a Worker for QuickJS and none for BloodJS.
- **"80.3× on 291 real scripts, 291/291 parity"** used private scripts and mock tools. Of the 291, 232 finished in both engines and matched. The other 59 failed in both and were counted as matches.
- **Psychoscript numbers** were removed, because nothing in this repo reproduces them.
- **"Hermes 0.13"** was Hermes 0.12.

# BloodJS benchmarks

Everything here was measured on one Apple Silicon Mac (`darwin-arm64`), and every table has a script that reproduces it. Times are medians in **µs**, lower is faster. A ratio below 1 means BloodJS was slower.

| Script | What it measures |
|---|---|
| `node benchmarks/run_compare.mjs --passes 6` | Tables 1 to 3. Writes [`results.json`](results.json). |
| `node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]` | Sandbox start-up and one host call, against QuickJS-WASI. |
| `node benchmarks/run_wasm_aot.mjs` | Table 5. |
| `bloodjs --quick --suite sandbox` | `Promise.all` fan-out and snapshot round trip. |

These are small synthetic loops written for this project, not an industry benchmark. Measure your own workload before you choose an engine.

## How the engines are compared

Every engine runs the same file, [`zomi_workloads.js`](zomi_workloads.js), unchanged. The engines take turns for several passes (six for the tables below), and each row keeps its fastest pass, which filters out other load on the machine.

After 60 frames, each run reports a score and a checksum of its state. The BloodJS VM, QuickJS-NG, Hermes, JSC, Node, and Bun agree **exactly** on all 19 workloads, and the script fails if an interpreter stops agreeing.

`--aot` gives the same results as Node, bit for bit. [`conformance/aot/`](../conformance/aot/) checks that on 426 fixed programs and on random ones, and table 5's script checks it on these kernels.

The JIT's kernel mode (`runKernel`) does **not** match exactly. It computes in 32-bit floats where JavaScript uses 64-bit, and the difference grows in chaotic simulations. After 60 frames, 14 of 17 JIT rows differ from Node: by 2.7% for `1000_boids_flocking`, 0.4% for `5000_particles_pool`, and less than 0.002% for the rest.

Engines: QuickJS-NG 0.18, Hermes (`-O`, the v0.13.0 release, which reports itself as 0.12.0), JSC with its JIT turned off, Node 22.22, Bun 1.5.

## 1. VM against other interpreters (no JIT)

| Workload | BloodJS VM | QuickJS-NG | Hermes | JSC (no JIT) | vs QuickJS | vs Hermes | vs JSC |
|---|---:|---:|---:|---:|---:|---:|---:|
| `step_50` | 4.43 | 7.83 | 6.35 | 10.70 | 1.77× | 1.43× | 2.42× |
| `step_500` | 43.75 | 77.27 | 63.54 | 107.37 | 1.77× | 1.45× | 2.45× |
| `step_5000` | 431.25 | 773.67 | 635.42 | 1,026.56 | 1.79× | 1.47× | 2.38× |
| `2000_homing_bullets` | 302.08 | 652.46 | 445.31 | 830.42 | 2.16× | 1.47× | 2.75× |
| `1000_boids_flocking` | 1,968.75 | 4,465.79 | 4,833.33 | 4,208.75 | 2.27× | 2.46× | 2.14× |
| `500_enemies_chase` | 51.04 | 96.37 | 76.39 | 134.83 | 1.89× | 1.50× | 2.64× |
| `5000_particles_pool` | 507.81 | 965.02 | 770.83 | 1,581.25 | 1.90× | 1.52× | 3.11× |
| `64_pvp_bots_ai` | 109.38 | 214.69 | 161.46 | 201.94 | 1.96× | 1.48× | 1.85× |
| `tail_soa_1000` | 44.27 | 70.43 | 55.21 | 96.72 | 1.59× | 1.25× | 2.18× |
| `ml_matmul_64` | 4,062.50 | 6,914.92 | 5,250.00 | 11,142.50 | 1.70× | 1.29× | 2.74× |
| `ml_mlp_softmax_128` | 137.50 | 216.79 | 152.08 | 352.37 | 1.58× | 1.11× | 2.56× |
| `audio_fm_synth_4096` | 273.44 | 431.70 | 238.28 | 493.44 | 1.58× | 0.87× *(slower)* | 1.80× |
| `image_sobel_128` | 1,083.33 | 2,367.87 | 1,333.33 | 3,298.89 | 2.19× | 1.23× | 3.05× |
| `physics_nbody_128` | 953.13 | 1,630.38 | 890.63 | 2,271.25 | 1.71× | 0.93× *(slower)* | 2.38× |
| `quant_blackscholes_4096` | 635.42 | 1,436.64 | 708.33 | 1,582.38 | 2.26× | 1.11× | 2.49× |
| `fib_28` | 5,625.00 | 16,083.50 | 12,600.00 | 15,435.00 | 2.86× | 2.24× | 2.74× |
| `sieve_10k` | 239.29 | 311.32 | 217.86 | 243.29 | 1.30× | 0.91× *(slower)* | 1.02× |
| `json_roundtrip_100` | 21.09 | 131.75 | 79.17 | 15.79 | 6.25× | 3.75× | 0.75× *(slower)* |
| `oop_gc_churn_500` | 43.13 | 89.31 | 88.54 | 53.05 | 2.07× | 2.05× | 1.23× |
| **Geomean** | | | | | **2.00×** | **1.45×** | **2.12×** |
| **Rows won** | | | | | 19/19 | 16/19 | 18/19 |

## 2. ARM64 JIT against V8 and JSC with their JITs on

| Workload | BloodJS JIT | JIT compile | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|---:|
| `step_50` | 0.08 | 118.21 | 1.78 | 1.20 | 22.25× | 15.00× |
| `step_500` | 0.68 | 21.96 | 18.22 | 12.24 | 26.79× | 18.00× |
| `step_5000` | 7.16 | 22.04 | 177.07 | 122.51 | 24.73× | 17.11× |
| `2000_homing_bullets` | 6.39 | 112.21 | 40.50 | 59.84 | 6.34× | 9.36× |
| `1000_boids_flocking` | 393.40 | 106.13 | 313.32 | 298.62 | 0.80× *(slower)* | 0.76× *(slower)* |
| `500_enemies_chase` | 1.30 | 112.29 | 5.03 | 6.38 | 3.87× | 4.91× |
| `5000_particles_pool` | 9.33 | 62.88 | 18.90 | 12.31 | 2.03× | 1.32× |
| `64_pvp_bots_ai` | 9.01 | 82.08 | 6.43 | 4.76 | 0.71× *(slower)* | 0.53× *(slower)* |
| `tail_soa_1000` | 0.80 | 27.96 | 7.73 | 3.04 | 9.66× | 3.80× |
| `ml_matmul_64` | 26.86 | 40.79 | 197.08 | 131.20 | 7.34× | 4.88× |
| `ml_mlp_softmax_128` | 1.16 | 73.96 | 7.62 | 5.70 | 6.57× | 4.91× |
| `audio_fm_synth_4096` | 6.42 | 28.83 | 79.09 | 34.23 | 12.32× | 5.33× |
| `image_sobel_128` | 9.01 | 55.67 | 34.43 | 31.22 | 3.82× | 3.47× |
| `physics_nbody_128` | 7.00 | 62.67 | 28.33 | 30.01 | 4.05× | 4.29× |
| `quant_blackscholes_4096` | 15.96 | 59.96 | 113.01 | 72.38 | 7.08× | 4.54× |
| `fib_28` | 76.54 | 11.13 | 1,708.12 | 1,083.45 | 22.32× | 14.16× |
| `sieve_10k` | 2.01 | 19.88 | 10.37 | 8.25 | 5.16× | 4.10× |
| **Geomean** | | | | | **6.21×** | **4.64×** |
| **Rows won** | | | | | 15/17 | 15/17 |

What to know before you quote these:

- **Part of the lead is 32-bit math.** Four floats fit in a NEON register, and V8 has to follow JavaScript's 64-bit rules.
- **These are the kernels the JIT was built for.** It handles numeric loops over typed arrays. `json_roundtrip_100` and `oop_gc_churn_500` are missing because it can't compile them.
- **`fib_28` measures a shortcut.** For `f(n - 1) + f(n - 2)`, the JIT turns the second recursive call into a loop. Change the function to `f(n - 1) + f(n - 2) + 1` and the lead over Bun drops from about 13× to 1.1×.

## 3. `--aot` against V8 and JSC with their JITs on

`--aot` computes in 64-bit floats and gives the same bits as V8, so nobody has an arithmetic shortcut here.

| Workload | BloodJS `--aot` | Node V8 | Bun JSC | vs V8 | vs Bun |
|---|---:|---:|---:|---:|---:|
| `step_50` | 0.46 | 1.78 | 1.20 | 3.87× | 2.61× |
| `step_500` | 4.50 | 18.22 | 12.24 | 4.05× | 2.72× |
| `step_5000` | 45.21 | 177.07 | 122.51 | 3.92× | 2.71× |
| `2000_homing_bullets` | 25.83 | 40.50 | 59.84 | 1.57× | 2.32× |
| `1000_boids_flocking` | 252.67 | 313.32 | 298.62 | 1.24× | 1.18× |
| `500_enemies_chase` | 4.75 | 5.03 | 6.38 | 1.06× | 1.34× |
| `5000_particles_pool` | 9.71 | 18.90 | 12.31 | 1.95× | 1.27× |
| `64_pvp_bots_ai` | 2.58 | 6.43 | 4.76 | 2.49× | 1.84× |
| `tail_soa_1000` | 4.33 | 7.73 | 3.04 | 1.79× | 0.70× *(slower)* |
| **Geomean** | | | | **2.18×** | **1.70×** |
| **Rows won** | | | | 9/9 | 8/9 |

Up to 0.3.0, `--aot` computed in 32-bit floats and could give different results from JavaScript. It was about 3.4× faster that way: 7.2× faster than V8 and 5.8× faster than Bun on this table.

## 4. Sandbox

One script, one async host call, a fresh VM each time, on the same thread with the Wasm module already compiled:

| | BloodJS (npm Wasm) | QuickJS-WASI 3.6.2 | Ratio |
|---|---:|---:|---:|
| Node 22 | 0.108 ms | 0.324 ms | 3.0× |
| Bun 1.5 | 0.088 ms | 0.268 ms | 3.0× |

Starting an empty Worker takes about 13 ms on Node and 3.5 ms on Bun. If your sandbox starts one per script, that cost outweighs the choice of engine.

Native build:

| | BloodJS |
|---|---:|
| `Promise.all` fan-out, inside the VM | 4.2 µs |
| Suspend → bytes → restore → resume | 42 µs, 5,219 bytes |
| Cold start, whole process (regex + Promise + JSON) | 1.8 ms (QuickJS-NG: 2.2 ms; an empty process: 1.4 ms) |

## 5. `--aot` compiled to Wasm

This compares AOT kernels inside the Wasm module with the same JavaScript run directly by V8, both in one Node process. Scores after 5 frames must be identical, or the script fails.

| Workload | V8 JIT | Wasm `--aot` | Ratio |
|---|---:|---:|---:|
| `step_50` | 1.93 | 0.64 | 3.00× |
| `step_500` | 18.41 | 6.38 | 2.88× |
| `step_5000` | 180.52 | 63.93 | 2.82× |
| `2000_homing_bullets` | 43.01 | 32.52 | 1.32× |
| `1000_boids_flocking` | 301.98 | 370.60 | 0.81× *(slower)* |
| `500_enemies_chase` | 5.83 | 4.67 | 1.25× |
| `5000_particles_pool` | 28.42 | 12.48 | 2.28× |
| `64_pvp_bots_ai` | 7.75 | 5.71 | 1.36× |
| `tail_soa_1000` | 7.86 | 5.89 | 1.34× |
| **Geomean** | | | **1.73×** |
| **Rows won** | | | 8/9 |

[`cf-worker/`](../cf-worker/) runs the same comparison inside Cloudflare Workers. We haven't published numbers from there.

## Corrections

Earlier versions of this page and the v0.2.0 release notes made claims that didn't hold up:

- **"Exact numerical parity across all engines"** was false. The published VM gave a different result from Node on 14 of 19 workloads. That's now fixed and checked on every run.
- **"17/17 against V8"** depended on JIT and AOT templates that matched the benchmark's own variable names in `1000_boids_flocking`, `64_pvp_bots_ai`, and `tail_soa_1000`. Renaming a variable lost the speedup. The templates are gone, and with the JIT the first two rows now lose to V8 (`--aot` still wins them).
- **"58×", "189×", and "216×" faster than QuickJS-WASI** mostly measured starting a Worker for QuickJS and none for BloodJS.
- **"80.3× on 291 real scripts, 291/291 parity"** used private scripts and mock tools. Of the 291, 232 finished in both engines and matched. The other 59 failed in both and were counted as matches.
- **Psychoscript numbers** were removed, because nothing in this repo reproduces them.
- **"Hermes 0.13"**: the binary in that release reports version 0.12.0, so we name both.
- **`--aot` "7.2× faster than V8"** (0.3.0) was measured with 32-bit math that could change results. The exact compiler is 2.2× faster.

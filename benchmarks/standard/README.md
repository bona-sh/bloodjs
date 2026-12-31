# Standard JavaScript Benchmark Harness

Reproducible runner comparing **BloodJS JIT** (`--unlimited --max-mem 1073741824 --allow-eval`)
against standalone **V8 `d8 15.8.62`** on industry-standard external JavaScript suites:

1. **Octane 2.0** (`chromium/octane`) — all 17 subtests (`Richards`, `DeltaBlue`, `Crypto`, `RayTrace`, `EarleyBoyer`, `RegExp`, `Splay`, `SplayLatency`, `NavierStokes`, `PdfJS`, `Mandreel`, `MandreelLatency`, `Gameboy`, `CodeLoad`, `Box2D`, `zlib`, `Typescript`), with a `var print = console.log;` shim for Zlib. Reports score (higher is better) and geometric mean.
2. **JetStream 3 — SunSpider** (`WebKit/JetStream/workloads/SunSpider`) — all 12 workloads run via `new Benchmark().runIteration()`. Reports median ms/iteration (lower is better) and geometric mean.
3. **JetStream 3 — ARES-6** (`WebKit/JetStream/workloads/ARES-6`) — `Air`, `Basic`, `Babylon`, and `ML` run via `new Benchmark().runIteration()` (with an inline `JetStream.preload` / `JetStream.getString` shim for `Babylon`). Reports median ms/iteration (lower is better) and geometric mean.
4. **Kraken 1.1** (`quickjs-ng/benchmarks` `kraken-1.1`) — all 14 workloads (`ai-astar`, `audio-*`, `imaging-*`, `json-*`, `stanford-crypto-*`). Loads `<name>-data.js` outside the timed window and measures `<name>.js` across fresh processes. Reports median ms, total ms, and geometric mean (lower is better).

## Usage

From the repository root on Linux x86-64:

```sh
# Build BloodJS release binary
blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs

# Install verified standalone d8 15.8.62 (optional; auto-installed on Linux x86-64 if D8 is unset)
D8=$(bash benchmarks/install-d8.sh)
export D8

# Run one suite or all suites
node benchmarks/standard/run.mjs --suite octane
node benchmarks/standard/run.mjs --suite sunspider
node benchmarks/standard/run.mjs --suite ares6
node benchmarks/standard/run.mjs --suite kraken
node benchmarks/standard/run.mjs --suite all --json .cache/standard-benchmarks/results.json
```

External repositories are shallow-cloned and cached under `.cache/standard-benchmarks/` (gitignored).

### Options

- `--suite octane|sunspider|ares6|kraken|all` — suite(s) to run (comma-separated supported; default `all`)
- `--filter <substr>` — run only workloads whose name matches `<substr>`
- `--bloodjs <path>` — BloodJS binary path (default `./bloodjs`)
- `--d8 <path>` — standalone `d8` binary path (default `$D8`, or auto-installed via `benchmarks/install-d8.sh` on Linux x86-64)
- `--no-d8` — run BloodJS without `d8` comparison
- `--passes <N>` — fresh-process passes for Kraken 1.1 (default `3`)
- `--warmups <N>` — override warmup iterations for SunSpider / ARES-6
- `--iterations <N>` — override measured iterations for SunSpider / ARES-6
- `--timeout <ms>` — per-process timeout in milliseconds (default `180000`)
- `--jit-stats` — pass `--jit-stats` to BloodJS
- `--json <path>` — save full structured results as JSON

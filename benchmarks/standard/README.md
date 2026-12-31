# Standard JavaScript Benchmark Harness

Reproducible runner comparing **BloodJS JIT** (`--unlimited --max-mem 1073741824 --allow-eval`)
against standalone **V8 `d8 15.8.62`** on industry-standard external JavaScript suites:

1. **Octane 2.0** (`chromium/octane`) — all 17 subtests (`Richards`, `DeltaBlue`, `Crypto`, `RayTrace`, `EarleyBoyer`, `RegExp`, `Splay`, `SplayLatency`, `NavierStokes`, `PdfJS`, `Mandreel`, `MandreelLatency`, `Gameboy`, `CodeLoad`, `Box2D`, `zlib`, `Typescript`), with a `var print = console.log;` shim for Zlib. Reports score (higher is better) and geometric mean.
2. **JetStream 3 — SunSpider** (`WebKit/JetStream/workloads/SunSpider`) — all 12 workloads run via `new Benchmark().runIteration()`. Reports median ms/iteration (lower is better) and geometric mean.
3. **JetStream 3 — ARES-6** (`WebKit/JetStream/workloads/ARES-6`) — `Air`, `Basic`, `Babylon`, and `ML` run via `new Benchmark().runIteration()` (with an inline `JetStream.preload` / `JetStream.getString` shim for `Babylon`). Reports median ms/iteration (lower is better) and geometric mean.
4. **Kraken 1.1** (`quickjs-ng/benchmarks` `kraken-1.1`) — all 14 workloads (`ai-astar`, `audio-*`, `imaging-*`, `json-*`, `stanford-crypto-*`). Loads `<name>-data.js` outside the timed window and measures `<name>.js` across fresh processes. Reports median ms, total ms, and geometric mean (lower is better).
5. **JetStream 3 — Pure-JS** (`WebKit/JetStream`, `--suite jetstream-js`) — 28 pure-JavaScript workloads requiring neither DOM nor WebAssembly (`cdjs`, `hash-map`, `raytrace-public-class-fields`, `raytrace-private-class-fields`, `FlightPlanner`, `OfflineAssembler`, `UniPoker`, `validatorjs`, `js-tokens`, `lazy-collections`, `sync-fs`, `async-fs`, `doxbee-promise`, `doxbee-async`, `json-stringify-inspector`, `json-parse-inspector`, `proxy-mobx`, `proxy-vue`, `bigint-noble-ed25519`, `threejs`, `first-inspector-code-load`, `multi-inspector-code-load`, `prismjs-startup-es6`, `mobx-startup`, `web-ssr`, `jsdom-d3-startup`, `typescript-lib`, `WSL`). Automatically inflates `.z` zlib payloads, injects JetStream 3 `preload`/`deterministicRandom` shims, runs `validate()`, and reports median ms/iteration and geometric mean (lower is better).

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
node benchmarks/standard/run.mjs --suite jetstream-js
node benchmarks/standard/run.mjs --suite all --json .cache/standard-benchmarks/results.json
```

External repositories are shallow-cloned and cached under `.cache/standard-benchmarks/` (gitignored).

### Options

- `--suite octane|sunspider|ares6|kraken|jetstream-js|all` — suite(s) to run (comma-separated supported; default `all`)
- `--filter <substr>` — run only workloads whose name matches `<substr>`
- `--bloodjs <path>` — BloodJS binary path (default `./bloodjs`)
- `--d8 <path>` — standalone `d8` binary path (default `$D8`, or auto-installed via `benchmarks/install-d8.sh` on Linux x86-64)
- `--no-d8` — run BloodJS without `d8` comparison
- `--passes <N>` — fresh-process passes for Kraken 1.1 (default `3`)
- `--warmups <N>` — override warmup iterations for SunSpider / ARES-6 / JetStream-JS
- `--iterations <N>` — override measured iterations for SunSpider / ARES-6 / JetStream-JS
- `--timeout <ms>` — per-process timeout in milliseconds (default `180000`)
- `--jit-stats` — pass `--jit-stats` to BloodJS
- `--jit-explain` — pass `--jit-explain` to BloodJS (captured into JSON output)
- `--json <path>` — save full structured results as JSON

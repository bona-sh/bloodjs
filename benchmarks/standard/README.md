# Standard JavaScript Benchmark Harness

The harness compares **BloodJS JIT** (`--unlimited --max-mem 1073741824 --allow-eval`)
against standalone **V8 `d8 15.8.62`** across seven groups. The JetStream groups are subsets and do not produce a full JetStream score. The final group contains local application workloads.

1. **Octane 2.0** (`chromium/octane`) — all 17 subtests (`Richards`, `DeltaBlue`, `Crypto`, `RayTrace`, `EarleyBoyer`, `RegExp`, `Splay`, `SplayLatency`, `NavierStokes`, `PdfJS`, `Mandreel`, `MandreelLatency`, `Gameboy`, `CodeLoad`, `Box2D`, `zlib`, `Typescript`), with a `var print = console.log;` shim for Zlib. Reports score (higher is better) and geometric mean.
2. **JetStream 3 — SunSpider** (`WebKit/JetStream/workloads/SunSpider`) — all 12 workloads run via `new Benchmark().runIteration()`. Reports median ms/iteration (lower is better) and geometric mean.
3. **JetStream 3 — ARES-6** (`WebKit/JetStream/workloads/ARES-6`) — `Air`, `Basic`, `Babylon`, and `ML` run via `new Benchmark().runIteration()` (with an inline `JetStream.preload` / `JetStream.getString` shim for `Babylon`). Reports median ms/iteration (lower is better) and geometric mean.
4. **Kraken 1.1** (`quickjs-ng/benchmarks` `kraken-1.1`) — all 14 workloads (`ai-astar`, `audio-*`, `imaging-*`, `json-*`, `stanford-crypto-*`). Loads `<name>-data.js` outside the timed window and measures `<name>.js` across fresh processes. Reports median ms, total ms, and geometric mean (lower is better).
5. **JetStream 3 — Pure-JS** (`WebKit/JetStream`, `--suite jetstream-js`) — a selection of pure-JavaScript workloads requiring neither DOM nor WebAssembly (`cdjs`, `hash-map`, `raytrace-public-class-fields`, `raytrace-private-class-fields`, `FlightPlanner`, `OfflineAssembler`, `UniPoker`, `validatorjs`, `js-tokens`, `lazy-collections`, `sync-fs`, `async-fs`, `doxbee-promise`, `doxbee-async`, `json-stringify-inspector`, `json-parse-inspector`, `proxy-mobx`, `proxy-vue`, `bigint-noble-ed25519`, `threejs`, `first-inspector-code-load`, `multi-inspector-code-load`, `prismjs-startup-es6`, `mobx-startup`, `web-ssr`, `jsdom-d3-startup`, `typescript-lib`, `WSL`). Automatically inflates `.z` zlib payloads, injects JetStream 3 `preload`/`deterministicRandom` shims, runs `validate()`, and reports median ms/iteration and geometric mean (lower is better).
6. **V8 Web Tooling Benchmark** (`v8/web-tooling-benchmark`, `--suite web-tooling`) — all 18 official real-world JavaScript developer-tool workloads (`acorn`, `babel`, `babel-minify`, `babylon`, `buble`, `chai`, `coffeescript`, `espree`, `esprima`, `jshint`, `lebab`, `postcss`, `prepack`, `prettier`, `source-map`, `terser`, `typescript`, `uglify-js`). Automatically clones `v8/web-tooling-benchmark`, builds self-contained per-target bundles into `.cache/standard-benchmarks/web-tooling/dist-targets/`, and reports median ms/iteration (lower is better), `runs/s` in JSON, and geometric mean.
7. **React & JS App Frameworks** (`benchmarks/standard/react-apps/`, `--suite react-apps`) — 6 local framework and library workloads bundled via `esbuild` into self-contained pure-JS scripts under `.cache/standard-benchmarks/react-apps/dist/`:
   - `react-ssr-dashboard` — React 19 (`react` + `react-dom/server` `renderToString` / `renderToStaticMarkup`) rendering a multi-page SaaS dashboard with nested Context/Memo components and a 500-row sortable/filtered data table.
   - `react-todomvc-ssr` — React 19 rendering Speedometer-style TodoMVC state transitions (create, toggle, filter, edit, clear 200 items).
   - `preact-ssr` — Preact (`preact` + `preact-render-to-string`) rendering the same SaaS dashboard tree.
   - `marked-markdown` — Marked compiling a large technical Markdown document (tables, fenced code blocks, nested lists, blockquotes, links) to HTML.
   - `zod-validation` — Zod validating 5,000 nested API JSON order payloads (enums, discriminated unions, transforms, error path).
   - `immer-state` — Immer (`produce()`) applying 250 Redux-style immutable state mutations across a deep normalized store (Proxy + structural sharing).

## Usage

From the repository root on Linux x86-64, with the pinned Blood and Node versions, npm, Git and network access:

```sh
# Build BloodJS release binary
blood pkg fetch
blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs

# Install verified standalone d8 15.8.62 (optional; auto-installed on Linux x86-64 if D8 is unset)
D8=$(bash benchmarks/install-d8.sh) || exit 1
export D8

# Run one suite or all suites
node benchmarks/standard/run.mjs --suite octane
node benchmarks/standard/run.mjs --suite sunspider
node benchmarks/standard/run.mjs --suite ares6
node benchmarks/standard/run.mjs --suite kraken
node benchmarks/standard/run.mjs --suite jetstream-js
node benchmarks/standard/run.mjs --suite web-tooling
node benchmarks/standard/run.mjs --suite react-apps
node benchmarks/standard/run.mjs --suite all --json .cache/standard-benchmarks/results.json

# Fast pre-merge correctness smoke gate (--no-d8, 0 warmups, 1 iter/pass, non-zero exit on error)
node benchmarks/standard/run.mjs --suite all --smoke
```

External repositories and npm bundles are cached under `.cache/standard-benchmarks/` (gitignored).

### Reading a run

**100% means the same speed as V8.** For Octane, divide the BloodJS score by the d8 score and multiply by 100. For elapsed time, divide d8 time by BloodJS time and multiply by 100. For example, 20 ms in BloodJS and 10 ms in d8 gives 50%. The JSON `speedPercent` field uses this convention. The original `ratio` field always holds the raw BloodJS value divided by the d8 value.

Each geometric mean includes only workloads with valid results on both engines. Its `count` and the number of `results` give the coverage. In a BloodJS-only run, the mean includes all successful BloodJS results and both comparison fields are `null`. A partial mean describes only the completed subset. Compare revisions over the same workloads with matching settings and hardware. Kraken requires every pass for each workload and reports a complete total only when all workloads finish.

For whole-suite Octane comparisons, use `suites.octane.fullSuiteGeomean` in the JSON report. It contains the geometric mean of the 17 reported scores only when every selected engine produced all 17 scores exactly once. It is `null` for smoke runs, subsets and incomplete runs. `suites.octane.geomean` still reports the successful subset with its count.

The runner saves the requested JSON before exiting with status 1 for missing scores, invalid samples, failed processes, timeouts or an empty selection. Individual rows retain error messages, timing samples and any requested JIT diagnostics. Use `--smoke` for correctness checks and run without diagnostics for timing.

`overall.official99GeomeanSpeedPercent` requires all 99 paired results from a scoring run. A win means strictly above 100%. `scorecards` also reports coverage for first iterations, estimated cold starts, peak resident memory and variation across passes. The cold start estimate includes process startup through the first iteration where available. Kraken measures a single run per process, and Octane subtracts its timed suite run from process wall time. Diagnostic runs retain measurements for investigation and leave official scores and `fullSuiteGeomean` empty.

### Options

- `--suite octane|sunspider|ares6|kraken|jetstream-js|web-tooling|react-apps|all` — suite(s) to run (comma-separated supported; default `all`)
- `--filter <substr>` — run only workloads whose name matches `<substr>`
- `--bloodjs <path>` — BloodJS binary path (default `./bloodjs`)
- `--d8 <path>` — standalone `d8` binary path (default `$D8`, or auto-installed via `benchmarks/install-d8.sh` on Linux x86-64)
- `--no-d8` — run BloodJS without `d8` comparison
- `--smoke` — fast correctness smoke gate (`--no-d8`, 0 warmups, 1 iteration/pass, exits non-zero if any workload fails)
- `--canary` — select nine canaries and five regression checks across the seven groups; can be combined with `--suite` or `--filter`
- `--strict-scoring` — reject smoke and JIT diagnostic flags before running workloads
- `--passes <N>` — fresh-process passes for each workload (default `3` for Kraken and `1` elsewhere)
- `--warmups <N>` — override warmup iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps
- `--iterations <N>` — override measured iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps
- `--timeout <ms>` — per-process timeout in milliseconds (default `180000`)
- `--jit-stats` — pass `--jit-stats` to BloodJS
- `--jit-explain` — pass `--jit-explain` to BloodJS (captured into JSON output)
- `--json <path>` — save full structured results as JSON

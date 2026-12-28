# AOT scoreboard

From the repository root, use Node 22.22+ or 24, npm and the Blood toolchain
pinned in `workspace.blood`. The standalone Node checks need only Node and npm.

```sh
npm ci --prefix benchmarks/scoreboard --ignore-scripts --no-audit --no-fund
node --test benchmarks/scoreboard/score.test.mjs
node benchmarks/scoreboard/score.mjs --smoke
```

For a comparison, build once and run on the same quiet host. The smoke command
exercises every case with one pair per engine. Omit `--smoke` for nine pairs.

```sh
mkdir -p .cache
blood pkg fetch
blood build bloodjs_native.main --opt 3 --lto thin -o ./.cache/score-bloodjs
node benchmarks/scoreboard/score.mjs --compiler ./.cache/score-bloodjs --native --smoke > .cache/smoke.jsonl
node benchmarks/scoreboard/score.mjs --compiler ./.cache/score-bloodjs --native > .cache/score.jsonl
tail -1 .cache/score.jsonl
```

Require exit 0 **and** a final `complete` record with 40 rows. Failures stop
the run; discard partial output. The first record identifies the platform,
Node/V8, pinned packages, compiler executable digest and native build. Each
case records raw times, median, units and A/A noise by engine and mode. Keep
the JSONL with the checkout commit and build command. There is no pooled score.

## What runs

`fixtures.json` fixes the corpus at `6e02d2e`. The runner uses matching local
bytes, otherwise `git show` at the full revision (requires that history).
Only the current compiler and its generated kernel implementation are under
test. Bundle hashes supplement npm lockfile integrity. Generated scripts and
the isolated Blood package live under `.work/` for the duration of a run.

* **28 general programs.** Each script keeps the entire definition prefix
  of `general.js` verbatim and calls one `T` entry. The pinned integers come
  from the last field of each stock Node row. The AOT probe compiles the
  entire one-shot script. A refusal on the shared prelude (`typeof` today)
  says nothing about which individual function bodies would compile alone.
* **Three standalone library-based tools.** Each script embeds one whole
  published bundle, a minimal CommonJS shell and real input. It runs to
  completion and emits the entire artifact. Acorn 8.19.0 parses the concatenated
  Zomi and general sources as ES2022 and serializes the AST. Marked 18.1.2
  renders the concatenated root and benchmark READMEs to HTML. TypeScript
  5.9.3 transpiles `cf-worker/src/index.ts` to ES5 with LF endings. No type
  checking, dependency traversal or execution of the emitted worker. The
  reference hashes cover stdout including its final newline, obtained with
  the installed Node APIs and the same options. These are complete fixed-input
  transformations. They measure library workloads, **not** the upstream CLIs
  or full host applications. Pulse alternatives require unavailable Node host
  APIs. No substitute stubs or reduced libraries are measured.
* **Nine game kernels.** `--native` builds the checkout's `aot_kernels.blood`
  with the frozen `bench.blood` seed and row calls. With `--compiler`, first
  require byte-identical `--emit-aot-kernels` regeneration. The corresponding
  Node factories come unchanged from `zomi_workloads.js`. These are separate
  implementations: Node loops inside a closure, Blood calls a step per frame.
  Both consume and compare score and transform sum after **each** game at its
  timed frame count (60, 300 or 600). The parent requires the exact frozen
  numeric pair and counts, with no tolerance. This can reject platforms with
  different rounding. Agreement does not imply identical intermediate state
  or array contents.

By default `--compiler` probes the one-shot general/tool sources with `--aot`.
`refused` requires a `JsError.Compile` diagnostic starting with `AOT:`, exit 1
and no output artifact. Syntax errors and other compiler errors fail the run.
Emission alone is `emitted-unverified`. Unrequested paths are `unprobed`.
Only validated compiled kernels count
as `native`. `fallback` stays zero because this runner never substitutes VM,
JIT or Node for AOT. No AOT timing is assigned to unsupported cases.

## Optional fresh native general programs

Requires a compiler supporting `--aot-program --fresh-node`. For example:

```sh
node benchmarks/scoreboard/score.mjs --compiler ./.cache/score-bloodjs --fresh-native --native --smoke > .cache/fresh.jsonl
```

`--fresh-native` replaces the legacy probe for all 28 general rows. Tools
keep their probe and `--native` independently controls the nine kernels.
Node and the compiler receive the same `script(name, false)` file. Each
successful emission builds in its own workspace with the repository pin
and the engine copied by the conformance harness. Each engine runs once
before sampling. Node must match the fixture; native preflight and every
timed process must match Node's exit status and raw stdout and stderr.
Only `native-fresh` earns `fresh.native` times. General warm runs remain
Node-only.

Exit 1 with stderr starting `AOT_UNSUPPORTED:`, `AOT_UNCLASSIFIED:` or
`AOT_SYNTAX:`, empty stdout and no artifact records `unsupported`,
`unclassified` or `syntax` respectively. Keep all three counts separate
and report native coverage out of 28. Other failures invalidate the run.

Run from a clean Git checkout. The environment distinguishes the checkout
HEAD (`sourceRevision`) from the frozen corpus (`revision`) and identifies
the supplied compiler by `compilerSha256`. HEAD omits uncommitted changes.
`generalFresh` records build arguments, process counts and `buildControls`.
For Blood version checks and builds, the runner sets `BLOOD_OBJ_CACHE=0`
and unsets `BLOOD_TOOLCHAIN`, `BLOOD_TOOLCHAIN_ACTIVE` and `BLOOD_CPU`
(`null` in JSON). It requires `blood --version` to match the workspace pin
before building with `--opt 3 --lto thin`.

Each general row records one compiler invocation (`emitMs`, including
refusals) and zero or one Blood builds (`buildMs` when built), with source
and emission digests and the Blood version when built. Both costs are
single wall-time observations in ms, even in a nine-round run. They exclude
workspace setup and version checks. OS file caches may be warm. Smoke
checks correctness and sampling with one pair per engine; it cannot
establish performance or build-time stability. Compare execution costs
per row only; never extrapolate an overall speedup from the supported subset.

## Sampling

* Fresh: wall ms from synchronous spawn through output collection and process
  exit, one call or game. Includes loading, setup, output and teardown.
  Excludes source generation, compilation and parent validation. File caches
  may be warm. No startup subtraction.
* Warm: separate processes. General uses 100 warmups then 200 timed calls;
  tools use 5 then 10. Time includes exact comparison with the first result
  on each call; the parent checks the printed result against the fixture.
  Kernel processes run 10 warmup games then 20 timed games, averaging elapsed
  time per frame. Both exclude creation and endpoint checks from game timers.
  Fixed repetition counts do not guarantee JIT stabilization.
* Each round runs Node/native/native/Node, reversing the order on alternate
  rounds, or Node/Node when alone. `aaPct` is
  `100 × abs(median(first / second per engine per round) − 1)`.
  `aaMedianAbsPct` is `100 × median(abs(first / second − 1))`, so opposite
  swings remain visible. One smoke pair cannot establish performance.

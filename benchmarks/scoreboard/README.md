# AOT scoreboard

See [native coverage](../../README.md#aot-coverage). Speed comparisons require
native AOT peers, identical inputs and independent verification of timed work.

From the repository root, use Node 26.15.1 (V8 14.6), npm and the Blood toolchain
pinned in `workspace.blood`. Node checks outputs and runs the tools.

```sh
npm ci --prefix benchmarks/scoreboard --ignore-scripts --no-audit --no-fund
node --test benchmarks/scoreboard/score.test.mjs
node benchmarks/scoreboard/score.mjs --smoke
```

To check the nine game kernels, build once. The smoke command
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
Node oracle, d8 version or reason for absence, pinned packages, compiler executable digest and native build. Each
case records raw times, median, units and A/A noise by engine and mode. Keep
the JSONL with the checkout commit and build command. There is no pooled score.
Without d8, output checks and native measurements still run. A mode with no
measured engine has an empty object. No Node times enter the samples.

## What runs

`fixtures.json` fixes the corpus at `6e02d2e`. The runner uses matching local
bytes, otherwise `git show` at the full revision (requires that history).
Only the current compiler and its generated kernel implementation are under
test. Bundle hashes supplement npm lockfile integrity. Generated scripts and
the isolated Blood package live under `.work/` for the duration of a run.

* **28 general programs.** Each script keeps the entire definition prefix
  of `general.js` verbatim and calls one `T` entry. The pinned integers come
  from the last field of each stock Node row. The AOT probe compiles the
  entire one-shot script. A refusal on the shared prelude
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
* **Nine game kernels.** `--native` builds the checkout's `aot/aot_kernels.blood`
  with the frozen `src/bench.blood` seed and row calls. With `--compiler`, first
  require byte-identical `--emit-aot-kernels` regeneration. The corresponding
  JavaScript factories come unchanged from `zomi_workloads.js`. These are separate
  implementations: d8 loops inside a closure, Blood calls a step per frame.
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

`--fresh-native` replaces the legacy probe for all 28 general rows. The three
library probes still use `--aot`; their refusals say nothing about
`--aot-program` support. `--native` independently controls the nine kernels.
Node, the compiler and optional [d8](../README.md) receive the same `script(name, false)` file. Each
successful emission builds in its own workspace with the repository pin
and the engine copied by the conformance harness. Node and native run once
before sampling. Node must match the fixture; native preflight and every
timed process must match Node's exit status and raw stdout and stderr.
Only `native-fresh` earns `fresh.native` times. General warm runs remain
d8-only unless `--warm-native` is also set.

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
establish performance or build-time stability. Verify equivalent work
independently before comparing execution times.

## Optional warm native general programs

Use the same clean checkout, pinned tools and release compiler as above:

```sh
node benchmarks/scoreboard/score.mjs --compiler ./.cache/score-bloodjs --warm-native --warm-export .cache/candidates --smoke > .cache/candidates.jsonl
```

`--warm-native` independently sends all 28 exact `script(name, true)` files
to `--aot-program --fresh-node-timed`. Combine with `--fresh-native` or
`--native` as needed. Fresh probes, tools and kernels retain their existing
behavior. Look for `warmAot` on general rows and `warmCoverage` (total 28)
on the 40-row completion record. The same refusal categories, isolated
builds, pin, build controls and separate emission/build costs apply.
The Node and native preflights and all d8 and native samples must exit zero, print the exact
fixture bytes including LF and write only one finite positive decimal
ns/call value with LF to stderr. Samples convert that value to µs/call.

Output parity alone earns `work-unverified`. Native runs once for preflight;
its time is discarded. Only d8 gets samples. Optional `--warm-export`
creates a new directory with `<name>/script.cjs` and `<name>/program` for
each built candidate. Keep the JSONL with their SHA-256 digests.

**Independent verification is external.** A trusted reviewer must trace
the exported executable separately, check both file hashes against the row,
and verify actual workload execution and comparisons against the initial
result on the correct sides of the timer. The first call establishes the
result. Count completed operations, including inlined code; loop trips,
printed values and counters from the candidate alone are insufficient.
If that cannot be established, omit the report. No tracer is bundled.

In a separate reviewed directory, retain the nonempty raw trace as
`<name>.trace` and a UTF-8 `<name>.json` with exactly these fields
(replace placeholders with the row name and lowercase SHA-256 hex):

```json
{
  "schema": "warm-trace-v1", "name": "<name>",
  "sourceSha256": "<script.cjs digest>", "executableSha256": "<program digest>",
  "traceSha256": "<raw trace digest>",
  "warmupCalls": 100, "timedCalls": 200, "warmupChecks": 99, "timedChecks": 200
}
```

```sh
node benchmarks/scoreboard/score.mjs --compiler ./.cache/score-bloodjs --warm-native --warm-evidence .cache/reviewed > .cache/warm.jsonl
```

Export and evidence require separate runs, `--warm-native`, and nonempty
paths. The evidence directory is read at the top level only. Entries other
than recognized general row reports and their matching traces (including
orphan traces) are ignored and listed in `generalWarm.ignoredEntries` in
the environment record. Reports are loaded before
execution. The runner trusts their provenance and interpretation; it checks
hashes and counts but cannot authenticate reviewers or interpret raw traces.
Run without tracing or instrumentation. Each candidate is rebuilt; even a
nondeterministic change in binary bytes invalidates the evidence. A malformed
or stale report for a corpus row aborts the run. Missing reports leave those
rows unverified. Only `native-warm` rows include `warm.native` paired samples,
A/A and report/trace identities. Archive the reviewed files alongside JSONL.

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
* Each round runs d8/native/native/d8, reversing the order on alternate
  rounds, or a pair of runs when only one engine is measured. `aaPct` is
  `100 × abs(median(first / second per engine per round) − 1)`.
  `aaMedianAbsPct` is `100 × median(abs(first / second − 1))`, so opposite
  swings remain visible. One smoke pair cannot establish performance.

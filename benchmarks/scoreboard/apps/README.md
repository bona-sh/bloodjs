# Hosted BloodJS application smoke check

This optional check runs three published CLIs in fresh processes on Node
and on Pulse's Node-compatible BloodJS host. It measures correctness only.
It contributes no rows to the 40-case scoreboard. A hosted VM pass gives
no evidence of AOT acceptance or native execution.

From this directory, with Node 22.22.x, npm and a reviewed `pulse-node` build:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test smoke.test.mjs
node smoke.mjs --pulse-node /absolute/path/to/pulse-node
```

Supply the executable explicitly. The runner executes it with your user
permissions and checks its reported engine, Pulse version and CommonJS
filesystem access before running any task. Use a build that defaults to
BloodJS. The sandboxed `pulse` command lacks the required host APIs.
The identity probe cannot authenticate an untrusted binary or detect a
runtime silently changing engines. Record the reviewed build revisions
along with the printed executable hashes.

Require exit 0 and `complete: 3 hosted VM applications matched Node`.
Each child must exit 0 with empty stderr. Both engines independently check
against the original Node 22.22.0 reference: SHA-256 of all stdout bytes
(including final newlines), and every output path and file digest in a
fresh working directory. The runner removes its temporary files on exit.
The original hosted reference used BloodJS `6e02d2e`, Pulse `f3e0dee`
with harness `01a3234`, Blood 0.0.25 on macOS arm64.

## Inputs and outputs

Use `npm ci` to verify the locked package tarballs. Repository inputs
come from BloodJS `bbd74cbe5a904f138eb1c32a5890b5fec5852d5a`. The runner
uses matching local bytes or reads the original blob with `git show`
and checks its hash. A shallow clone with changed inputs needs that history.

* **Terser 5.44.1** reads `packages/bloodjs/dist/index.js` from stdin,
  compresses the ES module twice and mangles names: 18,538 stdout bytes.
* **js-yaml 3.14.1** converts `.github/workflows/ci.yml` from stdin to
  pretty JSON: 28,324 stdout bytes. This older CLI is for this trusted,
  pinned fixture only. Never supply arbitrary YAML.
* **TypeScript 5.9.3** checks the published Zod 3.25.76 v3 entry and its
  dependencies in strict mode and emits ES2020 JS and declarations:
  empty stdout, 26 files totaling 219,586 bytes listed in `zod.sha256`.
  The entire `src/v3` tree is copied unchanged outside `node_modules`
  because compiling there emits only the two entry files.

## Separate compatibility failures

These observations on the original Pulse build are outside the three passes:

* js-yaml **4.1.1**, same stdin: argparse 2.0.1 uses `_AttributeHolder(Function)`.
  `class Action extends Function {}` throws an unsupported built-in subclass error.
* Prettier **3.6.2** `bin/prettier.cjs --no-config --no-editorconfig --end-of-line lf`
  on `cf-worker/src/index.ts`, `cf-worker/src/zomi_workloads.ts` and
  `packages/bloodjs/dist/index.js` in order: Node emitted 66,525 bytes.
  Pulse resolved the relative import in `new Function("s", "return import(s)")`
  from the working directory instead of the calling module. Running from
  the CLI's bin directory then failed in `index.mjs` with `__getProtoOf is not a function`.

## Future measurement protocol

First verify parity on the same quiet machine and record OS, architecture,
revisions, lockfile and executable hashes. For fresh runs alternate engine
order over ten pairs per case. Prepare inputs outside the interval, clear
outputs and persistent compile caches, then time spawn through exit with
pipes drained. Check every result outside the interval. Report raw samples
and medians per case; a fresh process can still benefit from OS disk caches.

For a separate warm experiment use a persistent process per engine and
identical public API drivers. Keep modules loaded, reread inputs and reset
task state (including a new TypeScript Program and clean output directory).
Include I/O through completion. Verify three discarded requests and ten
measured requests against the same CLI artifacts. If exact parity cannot
be established, leave warm results unavailable. Keep API and CLI results
separate and discard incomplete comparisons.

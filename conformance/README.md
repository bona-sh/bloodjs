# BloodJS conformance suite

Runs JavaScript snippets in BloodJS and in **Node.js 26.15.1 (V8 14.6.202.34-node.59)**. See [the oracle migration](node-26.md) for the changes from Node 22.

**Current result: 3,078 of 3,096 pass (99.4%).** The 18 known failures are recorded in [`baseline.json`](baseline.json). Strict CI rejects new failures and changes to recorded failures. For long value mismatches the baseline includes a SHA-256 digest of the full expected and actual values, since the printed previews can look identical.

This suite was written for BloodJS, and passing it doesn't make an engine ECMA-262 compliant. For the official tests, see [test262](#test262).

## ECMAScript Target

BloodJS targets:

- **ES5.1 Strict Mode** — lexical grammar, types, coercions, operators, control flow, functions/closures, prototypes, `Array`, `String`, `RegExp`, `JSON`, `Math`, `Number`, `Error`, URI helpers.
- **ES2015 (ES6) Core** — `let`/`const` + TDZ, per-iteration `for (let ...)` closure bindings, arrow functions (lexical `this`/`arguments`), default/rest/spread parameters, destructuring, template literals, `class`/`extends`/`super`, `for..of`, `Map`, `Set`, `Promise`, TypedArrays (`Float32Array`, `Float64Array`, `Int32Array`, `Uint8Array`), `Object.assign`/`Object.is`/`Array.from`/`Array.of`, `Symbol`, the iteration protocol, generators, tagged templates, property descriptors, `RegExp` flags (`y`).
- **ES2017–ES2020** — `async`/`await`, async generators, `for await`, `Object.values`/`Object.entries`/`Object.fromEntries`/`Object.hasOwn`, `String.prototype.padStart`/`padEnd`/`trimStart`/`trimEnd`/`replaceAll`, `Array.prototype.includes`/`flat`/`flatMap`/`at` + stable `sort`, optional catch binding, `Promise.prototype.finally`, `Promise.allSettled`, `RegExp` `s` (dotAll), lookbehind (`(?<=...)`/`(?<!...)`), named capture groups (`(?<name>...)`), Unicode properties (`\p{...}`), optional chaining (`?.`), nullish coalescing (`??`), logical assignment (`&&=`/`||=`/`??=`), numeric separators (`1_000`), `BigInt`.
- **Later additions** — `Promise.any`, `RegExp` `d` flag, iterator helpers.
- **BloodJS Sandbox Contract** — deterministic step budget (`--max-steps`), memory limit (`--max-mem`), call-depth/stack-overflow bounds, and bounded ReDoS execution.

Intentionally out of scope for the confined sandbox: `eval`, `new Function`, dynamic `import()`, `Proxy`, `WeakRef`, and host I/O APIs. The suite still tests a few of these, so they show up as failures.

## test262

[test262](https://github.com/tc39/test262) is the official test suite of JavaScript. `test262.mjs` runs it, in about a minute on a recent Mac and ten on a small Linux machine:

```sh
node conformance/test262.mjs --check         # fetches the suite the first time (270 MB on disk)
node conformance/test262.mjs --filter built-ins/Array --json failures.json
node conformance/test262.mjs --engine qjs    # the same tests in QuickJS-NG
node conformance/test262.mjs --check --update  # refresh after a successful check
```

These results use the native BloodJS CLI from this checkout and QuickJS-NG 0.18.0 on Linux x86-64. Both ran the [same Test262 revision](https://github.com/tc39/test262/tree/3bdf15a6e251c469fea90cc613486b84272785a7) with this repository’s runner.

| Files counted | BloodJS | QuickJS-NG |
|---|---:|---:|
| **All files run** | 35,633 of 50,572 (70.5%) | 40,848 of 50,572 (80.8%) |
| Language and built-ins | 34,728 of 45,418 (76.5%) | 39,340 of 45,418 (86.6%) |
| Language and built-ins after feature filtering | 33,841 of 35,582 (95.1%) | 35,276 of 35,582 (99.1%) |
| `language` | 19,977 of 21,622 (92.4%) | 21,063 of 21,622 (97.4%) |
| `built-ins` | 14,751 of 23,796 (62.0%) | 18,277 of 23,796 (76.8%) |
| `annexB` | 83 of 284 (29.2%) | 230 of 284 (81.0%) |
| `staging` | 687 of 1,317 (52.2%) | 1,141 of 1,317 (86.6%) |
| `intl402` | 25 of 3,436 (0.7%) | 23 of 3,436 (0.7%) |
| `harness` | 110 of 117 (94.0%) | 114 of 117 (97.4%) |

The first row counts every executed file once. The next two rows show overlapping subsets. The last six rows break down the first row by directory.

- Of **54,111 non-fixture files**, the runner skipped 2,692 marked `noStrict` and 847 marked `module`. It runs one strict script per remaining file and leaves `raw` sources unchanged. It does not run a separate sloppy variant.
- Both engines use the same **35,582 files** after excluding 9,836 language and built-in tests with a tag in [`LEFT_OUT`](test262.mjs). This is a metadata filter. Untagged uses of `eval` and dynamic function construction still count.
- Positive tests must **exit successfully**, even if they already printed a completion marker. This counts some unhandled promise rejections as failures in both CLIs. Negative tests must report the expected error. Results depend on the runner and host environment.
- BloodJS had **no crashes** and no processes reached the runner’s 20-second timeout. Five tests (four for Map and one for Set) hit the engine’s 10-second deadline and count as failures. QuickJS-NG received `SIGKILL` on `staging/sm/String/replace-math.js`, counted as a failed staging test. It had no timeouts.

[`test262.json`](test262.json) records folder totals, a digest of the sorted file paths, and one pass bit per executed file. `--check` fails if the file list changes, a previously passing file fails, or a process crashes or reaches the runner’s timeout. `--check --update` checks the old baseline before writing the new one. Use `--json` for per-file results.

## Differential suite layout (41 files, 3,096 tests)

| Suite | Spec Coverage | Tests |
|---|---|---:|
| `01_lexical_types.js` | Literals, radices, separators, escapes, `NaN`/`-0`/`Infinity`, `typeof`, `void`, ASI, comments, strict mode | 38 |
| `02_operators_coercion.js` | Arithmetic, `%`, `**`, bitwise, `===`/`==` matrices, relational, `&&`/`||`/`??`, `?.`, `&&=`/`||=`/`??=`, compound assigns, `delete`, `in`, `instanceof` | 46 |
| `03_control_flow.js` | `if`/`else`, `switch`, `for`/`while`/`do..while`, `for..in`, `for..of`, labeled `break`/`continue`, `try`/`catch`/`finally` abrupt completions | 36 |
| `04_functions_scopes.js` | Hoisting, TDZ, block scope, per-iteration `for (let)` closures, defaults, rest/spread, arrows + lexical `this`, destructuring, `arguments`, `.call`/`.apply`/`.bind`, recursion | 40 |
| `05_objects_classes.js` | Shorthand/computed/accessor object literals, `Object.*` static methods, `class`/`extends`/`super`/getters/setters/static/fields/`instanceof` | 37 |
| `06_arrays_typedarrays.js` | Full `Array.prototype` matrix (including 3rd `arr` arg & `thisArg`, stable `sort`, `flat`/`flatMap`, `at`, `Array.from`/`of`) + `Float32Array`/`Float64Array`/`Int32Array`/`Uint8Array` | 44 |
| `07_strings_regex.js` | Full `String.prototype` matrix, template literals + self-assignment aliasing, `RegExp` flags (`g`/`i`/`m`/`s`/`y`), backrefs, lazy quantifiers, lookahead/lookbehind, named groups, `lastIndex` | 37 |
| `08_collections_json_math.js` | `Map`, `Set`, `JSON.parse`/`JSON.stringify` (cycles, escapes, trailing garbage, `toJSON`), `Number.*`, `Math.*`, `parseInt`/`parseFloat`, `encodeURIComponent`/`decodeURIComponent` | 37 |
| `09_promises_async.js` | `Promise.resolve`/`reject`/`all`/`race`/`allSettled`, `.then`/`.catch`/`.finally`, `async`/`await`, microtask ordering | 28 |
| `10_sandbox_errors.js` | Runtime `TypeError`/`ReferenceError`/`RangeError`, `Error` hierarchy, isolated `SyntaxError` checks, step budget, memory limit, stack overflow, ReDoS bounds | 30 |
| `11_regressions.js` | Short snippets from an audit that compared BloodJS with Node: number formatting, collections, closures, `finally`, classes, dates, unsupported features, and invalid programs that must be refused | 795 |
| `12_strings_regex_deep.js` | Strings and `RegExp` in depth: Unicode, `replace` and `split` edge cases, `lastIndex`, invalid patterns, conversions, step and memory accounting | 146 |
| `13_objects_classes_deep.js` | Objects and classes in depth: `super`, fields, accessors, `__proto__`, property order, conversions, errors, nested `JSON` | 216 |
| `14_functions_control_deep.js` | Evaluation order, TDZ, destructuring, `finally`, `switch`, parameter scopes, `bind`, large functions | 126 |
| `15_arrays_typed_deep.js` | Arrays, typed arrays, `Map` and `Set` in depth: changes during callbacks, out-of-range indexes, conversions on write, limits | 132 |
| `16_numbers_math_date.js` | Number parsing and formatting, `Math`, bitwise operators, `Date` | 133 |
| `17_early_errors.js` | Programs JavaScript refuses before running them, next to valid ones that look almost the same | 208 |
| `18_objects_calls_promises.js` | Property descriptors, `freeze`/`seal`, deep recursion, catchable stack overflow, promise jobs, `Promise.any` | 32 |
| `19_symbols.js` | `Symbol`, the registry, well-known symbols, symbol keys | 21 |
| `20_iteration.js` | Iterables in `for..of`, spread and destructuring, closing iterators, built-in iterators | 29 |
| `21_generators.js` | `yield`, `yield*`, `return`, `throw`, `finally` | 20 |
| `22_async_generators.js` | `for await`, async generators, their queue and order | 20 |
| `23_iterator_helpers.js` | `Iterator.from`, `map`, `filter`, `take`, `drop`, `flatMap`, `reduce`, `toArray` | 23 |
| `24_text.js` | Tagged templates, `\p{...}`, `d` flag, `normalize`, `localeCompare`, `atob`/`btoa` | 32 |
| `25_combinations.js` | The features above used together | 22 |
| `26_differences.js` | Ordinary programs whose result once differed from JavaScript: `delete` with `?.`, `Reflect.set`, `for..in`, `super()`, early errors, built-in prototypes and their receivers | 384 |
| `27_weak_bigint_chains.js` | `WeakMap` and `WeakSet`, text and comparison of long `BigInt`s, long prototype chains | 14 |
| `28_long_code_wide_objects.js` | Long functions, objects and classes with many properties, texts as numbers, the variables of each pass of a `for` loop | 53 |
| `29_private_members_builtins.js` | Private members and who has them, objects that inherit from built-in prototypes, `Set` methods, `Array.from`, names that go during `for..in` | 25 |
| `30_keys_and_locale_text.js` | Property keys that look like names the engine uses itself, `toLocaleString` of arrays and other values | 40 |
| `31_definitions_and_deep_code.js` | Objects whose properties `Object.defineProperty` makes, `Object.prototype` methods on objects without a prototype, long chains and nested code | 25 |
| `32_exits.js` | `return`, `break`, `continue`, `throw`, and closed generators in every nesting of `finally` and loops | 13 |
| `33_own_properties.js` | Properties of your own on functions, arrays, maps, typed arrays, promises, and every other kind of object | 23 |
| `34_many_names_and_arguments.js` | Functions with hundreds or thousands of variables, parameters, and arguments | 21 |
| `35_names_globals.js` | `undefined`, `NaN` and `Infinity` as names, what the global object inherits, the list of built-ins that every host has ([`builtins.mjs`](builtins.mjs)) | 22 |
| `36_unhandled_rejections.js` | Which rejected promises end a program with exit code 1 | 29 |
| `37_captures_and_dates.js` | Closures that capture names from every kind of scope, and `Date` methods | 9 |
| `38_library_and_own_properties.js` | Newer built-ins on objects with properties of their own, and after a script replaced built-in names | 12 |
| `39_prototypes_and_thenables.js` | Functions that inherit from functions, built-in values and promises with a `then` of their own, conversions with own `join`, `toISOString`, `source`, additions to `Object.prototype`, enumerable globals, `structuredClone` of errors and views | 33 |
| `40_promise_steps.js` | Promise combinators, thenable calls, and callback order | 27 |
| `41_wrapper_objects.js` | `new String(x)`, `Object(x)` and the like with every operator, property function and built-in, `isWellFormed`, the old HTML methods of strings | 38 |

`vm_fuzz.mjs` runs random programs for the interpreter's fast paths: compiled loops, direct calls, inlined callbacks and the regular expression engine. Each runs normally, with `--no-fast-paths`, and in Node. The results must be the same, and the first two must also take the same steps, need the same `--max-steps`, and hold the same memory (`--stats` prints both numbers).

[`aot/`](aot/) holds the checks for `--aot`: `corpus.mjs` runs 546 fixed programs: 356 must give the results of the VM and Node bit for bit, and 190 must be refused by the compiler. `fuzz.mjs` runs random programs, where either is fine. With `--wasm`, both also build the programs as Wasm and compare that. `zeros.mjs` checks which of 0 and -0 a program picks, for every comparison of numbers from every kind of source: LLVM gets some of those wrong if it is allowed to. `endless.mjs` runs 18 programs that never finish, and checks that they hang when compiled too, with `--aot` or the JIT. `large.mjs` checks that a function too large for Blood is refused, and that smaller ones build. `reduce.mjs` shrinks a failing program. All of them build with the Blood version that `workspace.blood` names, which `pin.test.mjs` checks. `program.test.mjs` checks `--aot-program`: the programs it makes do what Node does with the script, and whatever it refuses, it neither runs nor writes. Half of the random programs are compiled with `--aot-wide`, and the `simd_*` programs a second time: it turns every loop that may be one into a vector loop, whether that is faster or not.

[`deep.mjs`](deep.mjs) searches the longest and deepest program of each kind (calls, parentheses, loops, patterns and so on) that BloodJS accepts, runs it on a native stack of 512 KB, and fails if it crashes or if the limit went down. With `--jit PATH` it does that for the JIT.

`jit.mjs` runs the same programs through the JIT, plus the modules of `math.mjs`, which call the `Math` functions on hard inputs. Each must give the VM's results bit for bit.

## How Differential Verification Works

1. **Batched Harness Execution**: For each suite, all synchronous tests are bundled into a single pure-ES5 harness script (and async tests into a single `--async` / ESM harness script), wrapping each test in `try/catch` and encoding values with a canonical serializer that distinguishes `undefined`, `null`, `NaN`, `-0`, `+0`, `Infinity`, and `-Infinity` (avoiding `JSON.stringify`'s lossy encoding).
2. **Node.js reference**. A failure of the reference harness is an oracle error (exit code `2`). Agreement with V8 alone cannot establish compliance with the standard.
3. **Automatic Binary-Split Isolation**: If BloodJS fails to parse, compile, or execute a batched suite (e.g., due to unsupported syntax or an uncaught fatal VM error), the runner automatically binary-splits the batch (`O(k log N)`) to isolate the exact failing test(s) without losing coverage on the remaining tests in the suite.
4. **Process-Isolated Tests**: Syntax-error tests (`mode: "syntax_error"`) verify that both `node --check` (ESM mode) and BloodJS reject invalid syntax, before running any of it. Sandbox confinement tests (`mode: "bloodjs_limit"`) verify that BloodJS enforces `--max-steps`, `--max-mem`, stack-depth, and ReDoS bounds cleanly without hanging or crashing. Whole programs (`mode: "exit_code"`) must print the same and end with the same exit code.
5. **Concurrent Execution**: Suites execute in parallel across CPU cores.

## Running Locally

Use the Node release in [`.node-version`](../.node-version) and a compiled `bloodjs` binary. Run `node tools/check-node.mjs` from the repository root to verify the reference runtime.

```sh
# 1. Build BloodJS
blood pkg fetch   # once, in a fresh clone
blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs

# 2. Run the full differential conformance suite
node conformance/run_conformance.mjs

# Custom binary path (or set BLOODJS_BIN)
node conformance/run_conformance.mjs --bin /path/to/bloodjs

# Filter to specific suite(s)
node conformance/run_conformance.mjs --suite 04_functions_scopes
node conformance/run_conformance.mjs --suite 07,09

# Write structured JSON results
node conformance/run_conformance.mjs --json conformance-report.json

# Print Markdown summary (also auto-appends to $GITHUB_STEP_SUMMARY in CI)
node conformance/run_conformance.mjs --markdown

# CI strict mode: exit 1 if any non-known-skip failure occurs
node conformance/run_conformance.mjs --strict

# Baseline workflow: track known failures and fail CI only on new regressions
node conformance/run_conformance.mjs --update-baseline
node conformance/run_conformance.mjs --strict --baseline conformance/baseline.json
```

## Exit Codes

| Code | Meaning |
|---:|---|
| `0` | All oracle checks passed (and in `--strict` mode, no unexpected BloodJS failures) |
| `1` | `--strict` mode detected one or more failing tests not listed in `--baseline` / `knownSkip` |
| `2` | Usage error, missing binary, or **Node/V8 oracle error** (bug in a test definition) |

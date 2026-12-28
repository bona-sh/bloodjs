# BloodJS reference runtime: Node 26.15.1

CI, benchmark orchestration, output checks and the differential baseline use [`.node-version`](../.node-version).
V8 speed comparisons require [verified standalone d8 15.8.62](../benchmarks/README.md).
`node tools/check-node.mjs` checks the installed version and V8 series. This
development pin leaves the published packages' `engines` ranges and Pulse's
separately versioned Node library alone.

## What changed in the differential suite

On Linux x64 the same 3,096 cases ran against one optimized BloodJS binary
from `43c0b7a` and three official Node binaries verified against `SHASUMS256.txt`.
Both older oracles gave identical answers. The two iterator checks below now
retain the `return()` calls that the old harness filtered out.

| Node | V8 | Passed | Failed | Oracle errors |
|---|---|---:|---:|---:|
| 22.22.0 | 12.4.254.21-node.33 | 3,079 | 17 | 0 |
| 22.22.3 | 12.4.254.21-node.56 | 3,079 | 17 | 0 |
| 26.15.1 | 14.6.202.34-node.59 | 3,078 | 18 | 0 |

Only five oracle results changed:

| Case | Explanation | BloodJS |
|---|---|---|
| `22_async_generators/delegation_to_objects` | When `yield*` delegates to an async wrapper around a sync iterator without `throw`, Node 26 tries `return()` and rejects with `TypeError`. Node 22 propagates the supplied `5`. Node 26 also closes the sync iterator on a rejected yielded value before propagating `"vr"`. | The `SYNC_STEP` helper in `generators.blood` still follows the old behavior. |
| `22_async_generators/for_await_failures` | A non-final sync iterator result contains a rejected promise. Both propagate `"rejected"`; only Node 26 logs `"sync closed"` first. | Missing the close on rejection in the same helper. |
| `23_iterator_helpers/take_and_drop_arguments` | Invalid limits close the source with zero arguments before throwing. Both versions give the same errors and conversions; 26 adds 16 calls to `return()`. | Matches 26. |
| `23_iterator_helpers/argument_checks` | All 84 invalid calls still throw `TypeError`. The 40 bad callbacks with valid iterator receivers now close the source. | Matches 26. |
| `27_weak_bigint_chains/weak_prototypes_and_receivers` | Node 26 adds `getOrInsert` and `getOrInsertComputed` to `WeakMap.prototype`. The `WeakSet` list, brands and receiver checks are unchanged. | Both methods are missing. |

The first two cases exercise [async-from-sync iterator semantics](https://tc39.es/ecma262/#sec-async-from-sync-iterator-objects).
The three mismatches remain visible in the report. Strict mode checks both
complete values even when the readable previews agree. There are no new skips.

The historical Node 22.22.3 baseline at `43c0b7a` recorded 3,064/3,084.
The current tree adds nine array/typed-array, one object/call and two iteration
cases. All three oracles agree on five repairs since that baseline: indexing
an emoji gives the high surrogate, joining surrogate halves restores the pair,
`encodeURIComponent` rejects a lone surrogate, and both `extends Array` and
`extends Map` work. The other 15 failures retain their categories and details.

## Other comparisons and engine work

* **Primitive patterns.** The pinned Test262 `cstm-*-on-*-primitive.js`
  cases exercise the object-only lookup of pattern methods. For each of
  `match`, `replace`, `replaceAll`, `search` and `split`, BigInt, boolean,
  number and string changed from fail to pass. For `matchAll`, BigInt, number
  and string changed; boolean already passed. Node 26 and BloodJS pass all
  24. The Test262 baseline, including the Float16 additions, is unchanged.
* **RegExp objects.** Separate from primitive lookup, Node 26's `@@match`
  and `@@replace` read `flags` instead of individual `global` and Unicode
  properties. This changes 42/492 lookup traces (14 each for text, object
  and boxed receivers), the patched `flags` getter, the four match/replace
  getter logs and the flag-coercion case. BloodJS still uses the older order.
  The `own flags` fixture advertises `g` on a non-global `/b/`: V8 keeps
  collecting the same match until it exhausts memory. Run that probe only in
  a bounded subprocess. A future engine change must retain the VM's limits.
* **Iterator bounds.** BloodJS rejects finite `take`/`drop` counts above
  `Number.MAX_SAFE_INTEGER` under the newer rule. Both Node versions accept
  `2 ** 53`. The direct Blood test continues to check the stricter rule.
* **Float16.** The old `--js-float16array` option exits 9 on Node 26.
  The CLI and Node 26 expose the APIs by default; embedded hosts must call
  `vm.offer_float16()`. The comparison now includes numeric sorting with
  negatives and signed zero, finding `-0` with `0`, and `TypeError` for
  Float16 Atomics. V8 installs the methods among the numeric methods;
  BloodJS appends them when enabled. The comparison checks names and
  descriptors independently of this installation order.
* **Error stacks.** Both Node lines and BloodJS install a configurable,
  non-enumerable own accessor. None passes Test262
  `built-ins/Error/prototype/stack/instance-not-enumerable.js`, which checks
  the newer prototype layout. This is independent of the Node upgrade.
* **Classic script parsing.** Node 26 accepts `new import('x').then` and
  `new import('x').thing()` in `vm.Script`; both Node 22 binaries reject
  them. This parser difference does not establish a change to the standard.
  BloodJS retains its syntax checks and conservative AOT fallback.

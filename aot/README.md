# BloodJS AOT (`--aot` and `--aot-program`)

BloodJS includes two ahead-of-time compilation modes in the native `bloodjs` CLI:

- **`--aot`**: compiles a numeric kernel module (`export const systems = [...]`) to Blood source for embedding in any Blood target (macOS, iOS, Linux x86-64, Wasm).
- **`--aot-program`**: compiles a standalone JavaScript script to a native Blood program (experimental).

## Kernel AOT (`--aot`)

```js
// game.js
export const systems = [{
  run(ctx) {
    const t = ctx.transforms;
    for (let i = 0; i < t.length; i += 12) t[i] += ctx.dt;
  }
}];
```

```sh
./bloodjs --aot game.js -o game_aot.blood
```

The output is Blood source. Add it to a Blood package, call `aot_step` from a function you `@export`, and build it for any target Blood supports.

## Standalone program AOT (`--aot-program`)

```js
// calc.js
'use strict';
function twice(x) { return x * 2; }
const answer = twice(20) + 2;
console.log(answer);
```

```sh
# In your clone of BloodJS. The new package has to be outside of it.
mkdir ../calc
cat > ../calc/package.blood <<EOF
Package {
    name: "aot_program"
    toolchain: "0.0.28"
    deps: [Dep { name: "bloodjs", caps: [], source: .Git { url: "file://$PWD", rev: "$(git rev-parse HEAD)" } }]
}
EOF
./bloodjs --aot-program calc.js -o ../calc/main.blood
cd ../calc
blood pkg lock                              # once, and after a change of `rev`
blood build aot_program.main -o calc
./calc                                      # 42
```

Keep the package name `aot_program`, and let `rev` name the commit that your `bloodjs` was built from: the program uses its code for printing numbers.

- **What it takes:** a strict script of at most 8 KB, made of functions over numbers (inside them also constant objects of numbers), `const` numbers computed from them, and one `console.log(number)` at the end. The program prints the numeric result, preserving `-0`.
- **Anything else is refused:** the command says why, exits with code 1, and leaves the output file as it was. It never runs the script, in the VM or otherwise. To run it in the VM, call `bloodjs` without this option.
- **Only for scripts you trust:** compiled programs have no program-wide step, memory, or time budget. Recursive helpers and private arrays of records have fixed limits described below. All modes of `--aot-program` refuse VM limits such as `--max-steps`. As shown here it takes only `-o`. You can add one of the two options below, `--fresh-node` or `--fresh-node-timed`, but not both.

## `--fresh-node`

`--fresh-node` lets `--aot-program` take one more kind of script: functions put into an object, of which the last line calls one. The rest of the setup stays the same:

```js
// sums.js
var sums = {};
sums.odd = function () { var n = 0; for (var i = 1; i < 100; i += 2) { n += i } return n };
console.log(sums.odd());   // 2500
```

```sh
./bloodjs --aot-program --fresh-node sums.js -o ../calc/main.blood
```

With this option **you promise what the compiler cannot see**. If any of it is not so, the program can print something else than the script would:

- The input is a classic script that runs once in a fresh environment, with no preload scripts or external callers.
- Its top-level names are private to it: nothing on the global object or in a wrapper has the same names.
- The host provides the usual `console` and `performance` objects. Reading them or their `log` and `now` properties has no side effects. The built-in prototypes are unchanged.

The function that is called takes no arguments and computes one number from its own variables. The others are checked for syntax but left out. The script can have at most 512 KB. Loops can run forever outside the private array cases with work limits described below.

Loops can be `for`, `while`, and `do`, also without an end of their own, as in `for (;;)` and `while (true)`. `break` can leave the nearest loop, and `return` any of them. `continue`, labels, and a `break` from the middle of a `switch` clause are refused. A small innermost `for` or `while` loop gets one copy of its round for each remainder when it has a `switch`, reads a local table of integer literals at `n % M` (`M` constant, from 2 to 16 and at most the length of the table), increments the counter `n`, whose range is proven, and calls nothing but `Math`. Until `n` changes, the place in the table is then a constant in each copy.

Local arrays of numbers can be filled in a counted loop, several at once. Outside the private recursive numeric array case below, each numeric array index needs a proof that the element exists. The compiler finds it by following the integers that variables and array elements can hold, through arithmetic, conditions, and loops. So `a[b[i]]` compiles if everything that is ever stored in `b` is an index of `a`.

The same proof decides how numbers are kept. A local variable or array is held in 64-bit integers if everything that is ever stored in it is an integer within 2^53 that is never `-0`. Counters, hashes, bit operations, and lookup tables then run without conversions. All others stay 64-bit floating point, as do those that are only ever read as such.

In either fresh mode, a method can keep one private `new Map()` with ASCII string keys and numeric values. It can make up to 65,536 `set` calls, read with `get(key) || fallback`, and use `forEach` to update one numeric accumulator from the value and key length. Replacing a value keeps its original insertion order.

Keys can come from splitting a short ASCII literal on a nonempty ASCII literal separator when the compiler can prove the index is in range. You promise that `Map`, its `get`, `set` and `forEach` methods, and `String.prototype.split` are the original built-ins. The separator’s prototype chain must also be unchanged: looking up `Symbol.split` on it must find no hook or getter on `String.prototype` or `Object.prototype`.

Both fresh modes support one closed registry function with nested helper functions. Helpers may read immutable numbers from their enclosing functions.

- **Helpers without recursion** can also take plain arrays of numbers from their caller, read and write elements whose index is proven to exist, and use `Math.sqrt`, `Math.round`, `Math.floor`, and `Math.imul` (also available in standalone fresh numeric functions). They cannot make such an array longer, and one call cannot pass the same array twice. You promise that `Math` is the built-in one.
- **Rectangular arrays of numbers**, such as `m[i][j]`, can be built by the method or by a helper that returns them, as in `var m = make(3, 4, function (i, j) { return i + j })`. Every row must be new and get the same constant length from counted loops. The functions passed must be written in place and only compute numbers. Both indices of each access need a proof. A row cannot be used on its own, and such an array cannot be passed to another helper. All arrays of a method and its helpers together hold at most 65,536 numbers.
- **Helpers that call themselves directly** take only numbers. Mutual recursion between them is refused.
- **One self-recursive helper can share a private numeric array** with its registry method. The method starts with a dense `var` array literal and can fill it with unconditional `push` calls in counted loops, including values from stateful numeric factories. The helper takes numeric arguments, uses loops and direct calls whose results are discarded, and can read and write dynamic numeric keys. The array cannot escape or have aliases. The compiler refuses uses that could distinguish a missing value from its numeric conversion (`NaN`), such as returning a possibly missing element directly.
- **A single recursive search helper** can also take fresh `[]` arguments alongside small integer literals. It can mark and clear indexed slots with booleans and test them in conditions. Arrays must stay in their original argument positions. The compiler refuses reads that distinguish holes from `false`, escaping arrays, and indices it cannot bound. Counted `for` loops can skip an iteration with `continue` or return early.

### Private arrays of records

In either fresh mode, a registry method can start with `var a = []` and share it with up to eight nonrecursive local helpers. The array stays private. Helpers can take and return numbers or record references. All records must have the same one to 16 numeric fields in the same order. Fields can be initialized by stateful numeric factories in the method. Copies and indexed swaps preserve identity: changing a field through one reference updates every alias, even after `pop()` removes the array entry.

The method and helpers can use numeric keys, read `length`, call `push(record)` and call `pop()`. A missing key or empty `pop()` yields `undefined`, which can be tested before reading a field. Accessing a field on `undefined` stops the program with `TypeError`. Pushing past the maximum JavaScript array length stops it with `RangeError`. The array methods and prototype chains must be unchanged.

Each invocation allows 65,536 record allocations (including popped records), 65,536 simultaneous array properties (holes cost nothing), and 4,194,304 local helper calls and loop iterations combined across the method and its helpers. Exceeding a limit reports `Error: record allocation limit exceeded`, `Error: array property limit exceeded` or `Error: array work limit exceeded`, respectively. These errors and the exceptions above preserve prior output, print one diagnostic to stderr and exit with code 1 without replay.

Both modes can also consume a local synchronous generator directly in `for…of`. It can yield numbers from private array literals up to 24 levels deep, delegate to itself on a child guarded by `Array.isArray`, or use `yield*` on a flat numeric array. Each call starts a fresh traversal. The arrays must stay unchanged, the iterator cannot escape, and the consumer must run to completion. You promise that `Array.isArray`, the array and generator iterator prototypes, `Symbol.iterator` lookup and `next` are unchanged.

Both modes also accept `visit(build(depth))` with a literal integer depth from 0 through 62. Builders return immutable records with the same one to eight fields. At depth zero every field is `null`; otherwise each holds a fresh record built at depth minus one. A visitor checks a field against `null` before descending and returns a number. The compiler bounds construction and traversal separately at 65,536 records or visits per registry invocation, including counted loop repetitions. Each evaluation owns its records until the visitor returns.

A closed registry method can build and update local records with numeric fields and nullable links. All records share one layout of up to 16 fields. Assigning a record to another `var` preserves its identity. A link read from a field needs a local guard such as `if (p)` or `while (p !== null)` before dereference. Allocations are limited to 65,536 field slots per invocation and may repeat only in counted `for` loops. Traversal can rewire links, including cycles. As with other loops, termination is up to the script. Only a number can leave the method.

### Private records and values

Closed methods can also fall back to **private records and values** when no faster lowering applies. A record can hold single ASCII characters, strings, numbers, private arrays, private sets/maps and earlier records, including shorthand and numeric-only records, and its fields can be updated in place (by assignment, compound assignment, and `++`/`--`); every alias sees the change. Each property has one type across all layouts. Code can share an initialized cursor, read ASCII strings by index, `at`, `charAt` or `charCodeAt` (including a postfix increment), build single ASCII characters with `String.fromCharCode` when the code unit is proven within 0–127, transform and search ASCII strings with `slice`, `substring`, `trim`, `trimStart`, `trimEnd`, `padStart`, `padEnd`, `repeat`, `replace`, `replaceAll` (including `$` replacement patterns), `toLowerCase`, `toUpperCase`, `split`, `indexOf`, `lastIndexOf`, `startsWith`, `endsWith` and `includes`, convert or parse values with `Number(...)`, `String(...)`, `Boolean(...)`, unary `+`, `parseInt(s[, radix])` and `parseFloat(s)`, test values with `isNaN`, `isFinite`, `Number.isNaN`, `Number.isFinite`, `Number.isInteger` and `Array.isArray`, read `Math` constants (`PI`, `E`, `LN2`, `LN10`, `SQRT2`, `SQRT1_2`, `LOG2E`, `LOG10E`) and `Number` constants (`MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER`, `EPSILON`, `POSITIVE_INFINITY`, `NEGATIVE_INFINITY`, `NaN`, `MAX_VALUE`, `MIN_VALUE`), handle genuine JavaScript errors (`throw new Error(...)` and `TypeError`) with structured `try { … } catch (e) { … }` (reading `e.name` and `e.message` while never catching internal work/memory/depth/bounds traps), use exponentiation (`**`, `**=`) and short-circuiting nullish coalescing (`??`, excluding possibly absent numbers where `NaN` and `undefined` share storage), inspect record properties with `Object.keys(record)`, `Object.values(record)` (when all fields have one type), `Object.hasOwn(record, "prop")`, static `"prop" in record` and `for…in` over private records (snapshotting live key insertion order), serialize primitives, arrays and private records with one-argument `JSON.stringify(value)` (capped at 64 KiB and depth 64, raising `TypeError` on cycles and refusing array-index record keys or possibly absent numeric field writes), call `Math.imul`, `Math.floor`, `Math.sqrt`, `Math.abs`, `Math.ceil`, `Math.trunc`, `Math.round`, `Math.min`, `Math.max`, `Math.pow`, `Math.sign`, `Math.clz32`, `Math.fround`, `Math.sin`, `Math.cos`, `Math.tan`, `Math.asin`, `Math.acos`, `Math.atan`, `Math.atan2`, `Math.exp`, `Math.log`, `Math.log2`, `Math.log10`, `Math.cbrt` and two-argument `Math.hypot`, loop with `for`, `while`, `do…while` and `for…of` (over private arrays, private sets and ASCII strings), and dispatch on a tag switch to returning branches. Private `new Set()` (of numbers or ASCII strings) and `new Map()` (number or ASCII string keys to number, string or record values) preserve SameValueZero key semantics and insertion order across `add`/`set` (chaining), `get`, `has`, `delete`, `clear`, `size`, `for…of` (on sets) and inline `forEach`, sharing the same 16 MiB room and work budgets. Arrays of records, of text or of numbers can grow with `push` and `unshift`, shrink with `pop` and `shift`, remove or insert elements in place with `splice`, write dense indices (updating existing elements, appending at `length`, and on numeric arrays applying compound assignments and `++`/`--` to existing elements), fill ranges in place with `fill`, copy or combine with `slice`, `concat`, `toReversed`, `with` (raising `RangeError` for an index outside the array; a possibly absent index that is `NaN` or `undefined` stops the program when the array is empty) and `toSorted` (under the same rules as `sort`), search with `indexOf` and `lastIndexOf` (and `includes` on text and record arrays), reverse in place with `reverse`, sort stably in place with `sort()` (on text and number arrays) or `sort(cmp)` (on number, text and record arrays) with an inline comparator that only subtracts the same key of its two parameters, such as `(a, b) => a - b` or `(a, b) => b.k - a.k` (a key that is `NaN` or `undefined`, or two equal infinite keys read from a property, stops the program with `Error: private sort key is not a number`), iterate, search and transform with inline non-escaping callbacks via `forEach`, `map`, `filter`, `some`, `every`, `find`, `findIndex`, `findLast`, `findLastIndex` and two-argument `reduce`, be read by index, `at` and `length`, and be passed, returned, captured or kept in a field; text arrays can also be joined with `join`; every alias sees a change. Out-of-bounds, negative or non-integer index writes stop the program with `Error: private array index out of bounds`. Other array writes and methods are refused. Helpers and callbacks cannot escape, and a function whose locals are captured cannot reenter itself.

The trigonometric, exponential and logarithmic functions, `Math.cbrt` and `Math.hypot` give the same results as the bloodjs interpreter. ECMAScript leaves their precision to the engine, so ordinary results can differ from Node's in the last one or two bits. On macOS and Linux the same input can also differ between the two.

Both modes compile the same private-value subset for ordinary top-level scripts (including a single nullary top-level IIFE or minified unary IIFE `!`/`void`/`+`/`-`/`~`, top-level declarations, statements, loops and one final `console.log(expr)`, or up to 16 sequential `console.log` outputs — including multi-argument space-separated `console.log(a, b, …)` up to 8 arguments — sharing only hoisted function declarations and pure primitive `const` bindings) and single-output closed registry or CommonJS/UMD/revealing-module IIFE wrappers (including minified unary-prefixed wrapper IIFEs, block/concise arrow-function exports and wrappers, multi-declarator `var`/`let`/`const`, `module.exports = factory()` return-object bundles with trailing `lib = module.exports`, omitted inert wrapper parameters, `__esModule` markers, `exports.a = exports.b = void 0` pre-initialization, chained export assignments up to eight deep, `Object.assign(exports, …)` and static `Object.defineProperty` value/getter exports, flat or nested constant option object literals and numeric arrays as call arguments, constant default parameter values, calls through a top-level alias (`const fn = lib.parse` or `const { parse } = lib`), and `console.log(JSON.stringify(lib.k(...)))`), when the printed value is a definite number, ASCII string or boolean. Text-scan methods also support ASCII case-insensitive `/i` (and single-use `/gi`/`/ig`) regexes, ASCII shorthands (`\d`, `\D`, `\w`, `\W`, `\s`, `\S` with exact UTF-16 whitespace parity), negated ASCII classes (`[^…]`), escaped ASCII punctuation/control literals, the dot wildcard (excluding line terminators unless `/s` is set), the ASCII word boundaries `\b` and `\B`, anchored ASCII literal prefixes, unquantified non-capturing groups `(?:…)`, anchored ordered ASCII alternations `^(?:a|b|…)`, and anchored non-backtracking greedy quantifiers (`+`, `*`, `?`, `{m,n}`) for `.test()`, `!!exec`, and private match bindings (including `s = s.slice(m[0].length)` advances). Under `--fresh-node-timed`, single- and multi-output private-value entry scripts may also wrap their workload in a `performance.now()` / `console.error(...)` timing harness. No top-level binding may take the name of a global, and functions that are never called must still compile. This is tried only when the mode has no other way to compile the script. The limits below are then those of the whole program.

Each invocation has 1,048,576 units of work. Each helper, callback or method entry, each loop condition check, each `for…of` or array-callback iteration, and each merge step of `sort(cmp)` costs one unit. Array `shift`, `unshift` and `fill` also cost one unit per 32 elements moved or written, rounded up, and default `sort()` charges one unit per 256 bytes of merge passes and text comparisons. Array `indexOf`, `lastIndexOf` and `includes` charge one unit per 256 bytes of work, rounded up per search: 8 bytes per element visited plus the text length when comparing equal-length string contents. Searches stop charging at the first match. String `repeat`, `replace` and `replaceAll` also charge one unit per 256 bytes scanned or written. Exhaustion reports `Error: private work limit exceeded`.

Each invocation allows 4,096 bytes per constructed string and 16 MiB for everything it stores. Nothing is freed before it returns. A record takes 8 bytes for each property of the full layout, which has up to twelve distinct properties. An array takes 48 bytes and 8 for each element. A string kept in a record or an array takes 24 bytes and its length, but constants count once and single characters nothing. Buffers that grow can briefly need three times as much memory, at most 48 MiB, which is less than the 64 MiB that the interpreter allows by default. Texts in local variables of active calls are not part of the 16 MiB. Active calls share 2 MiB: each takes 512 bytes and the size of the code generated for its function. So small functions can be more than a thousand calls deep, functions up to 32 KiB of generated code at least 64, and even the largest functions at least 15, including the method. A missing character compares as `undefined`; missing numeric fields may enter arithmetic, where they convert to `NaN`. Dereferencing an absent child, array or text stops the program with `TypeError: Cannot read properties of undefined`. Exceeding a limit also stops execution with exit code 1, preserving earlier output.

### Compiled recursion limits

Apart from the helpers with tagged records above, ordinary nested recursion allows 64 simultaneous calls including the registry function. The depth limit alone leaves the total number of calls unbounded. V8 can accept deeper calls.

For the **private numeric array** case, each registry method invocation starts with fresh limits:

| Limit | What counts | Diagnostic on stderr |
|---|---|---|
| 64 active helper calls | The first helper call and its active descendants, excluding the registry method | `Error: nested call depth exceeded` |
| 4,194,304 units of work | One per helper call plus one per loop iteration inside the helper, across all depths. Array setup is excluded. | `Error: array work limit exceeded` |
| 65,536 extra properties | Distinct numeric keys outside the initial dense array. Rewriting a key or leaving a gap costs no extra slots. | `Error: array property limit exceeded` |

Exceeding any of these limits stops the program with exit code 1 and one diagnostic. Ordinary nested recursion uses the same depth diagnostic. Earlier effects, including stdout and stderr, remain intact. The program skips subsequent statements and never replays the script or falls back to the VM.

## `--fresh-node-timed`

`--fresh-node-timed` takes its place for scripts that do several things in order: call functions that call each other, print numbers with `console.error` anywhere and `console.log` outside of functions, read `performance.now()`, and stop with an `Error`:

```js
// steps.js
var start = performance.now(), steps = {};
steps.half = function (x) { if (x < 1) throw Error('too small'); return x / 2 };
function run(n) { for (var i = 1; i < n; i++) console.error(steps.half(i)); return n }
console.log(run(3));                       // 3, after 0.5 and 1 on stderr
console.error(performance.now() - start);  // some milliseconds
```

```sh
./bloodjs --aot-program --fresh-node-timed steps.js -o ../calc/main.blood
```

You promise all of the above, and more:

- The global `Error` and how it captures a stack are untouched, and nothing handles or watches uncaught exceptions.
- The host supplies unmodified `performance.now`, `console.log` and `console.error`. Looking them up has no side effects.
- Both output streams work. A failed write to stderr stops the compiled program with an error.
- The clock of the system never goes back.

Use differences between `performance.now()` readings to measure elapsed milliseconds. The clock starts when the compiled program starts. An uncaught `Error` prints `Error: ` followed by its message to stderr and exits with code 1. The diagnostic omits the source location and stack. The supported form is `if (…) throw Error('text')` inside a function.

The same recursion and private array limits apply in timed mode. Other loops can still run forever, so this too is **only for scripts you trust**. Use one of the two options, not both. `bloodjs` never tries the other, and each takes some scripts that the other refuses.

## Refusal diagnostics

With either option, if there is no program, the exit code is 1, the output file stays as it was, and nothing has run. `bloodjs` does not try another way by itself. The start of stderr says why:

| Stderr starts with | Meaning |
|---|---|
| `AOT_UNSUPPORTED:` | The script is valid, but there is no native program for it. |
| `AOT_UNCLASSIFIED:` | The parser refuses the script, which may still be valid. Check with V8. |
| `AOT_SYNTAX:` | The script has a syntax error for certain: no JavaScript engine accepts it. |
| `bloodjs error:` | Something else: wrong options, or a file that cannot be read or written. |

`AOT_SYNTAX` is only said with a proof that does not rest on the parser's refusal, and there are two: brackets that do not match, and one name that `let`, `const`, or `class` declares twice in the same block. A `/` that divides or starts a regular expression ends the search, because the parser can take one for the other: brackets count only before the first of them, and names only in a script without any.

**Every other refusal by the parser is `AOT_UNCLASSIFIED`**, and that includes many real errors, such as a `break` outside of a loop. The parser knows only strict syntax, does not know all of the newest, and refuses HTML-like comments and code that is nested too deeply. Without one of the two options, refusals have no such prefix.

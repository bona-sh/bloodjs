// Tests for the npm package `bloodjs-jit`: API behaviour, and results compared with the JavaScript engine
// running this file. Works on Node (native CLI backend) and Bun (bun:ffi backend):
//
//   node jit.test.mjs        bun jit.test.mjs
//
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as jit from "./dist/index.js";

const { compileAndRunFn, runKernel, evalNative, runBenchmarks, resolveNativePaths, isJitAvailable } = jit;
const onBun = typeof Bun !== "undefined";
const backend = onBun ? "bun:ffi" : "native-cli";
const runtimeName = onBun ? `Bun ${Bun.version}` : `Node ${process.version}`;
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    if (process.env.VERBOSE) console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}\n${err.message ?? err}`);
  }
}

if (!(await isJitAvailable())) {
  console.log(`bloodjs-jit has no build for ${process.platform}-${process.arch}; nothing to test`);
  process.exit(0);
}
console.log(`Running bloodjs-jit tests on ${runtimeName} (${backend})...`);

const show = (v) => (typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : typeof v === "object" ? JSON.stringify(v) : String(v));

// ---------------------------------------------------------------------------------------------------------
// Reference implementations
// ---------------------------------------------------------------------------------------------------------

/** What JavaScript returns for `name(arg)`; BloodJS code is always strict. */
function refFn(code, name, arg) {
  try {
    return { value: new Function(`"use strict";${code}\n;return ${name}(arguments[0]);`)(arg) };
  } catch (err) {
    return { threw: String(err) };
  }
}

/** Runs a kernel module like jit/host.blood does: 12 floats per entity, `ctx.time`/`ctx.tick` advance first. */
function runSystems(systems, { entities = 1, frames = 1, dt = 1 / 60 } = {}) {
  const n = Math.max(1, entities);
  const transforms = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) {
    const angle = i * 0.13;
    const radius = 2 + i * 0.05;
    transforms.set([Math.cos(angle) * radius, Math.sin(angle) * radius, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0], i * 12);
  }
  const ctx = { dt, time: 0, tick: 0, transforms, hud: { score: 0, status: "playing" } };
  for (let f = 0; f < Math.max(1, frames); f++) {
    ctx.time += dt;
    ctx.tick += 1;
    for (const s of systems) s.run(ctx);
  }
  return Number(ctx.hud.score);
}

function refKernel(code, opts) {
  const systems = new Function(`"use strict";${code.replace(/export\s+const\s+systems/, "const systems")}\n;return systems;`)();
  return runSystems(systems, opts);
}

async function checkFn(src, name, args, engine) {
  for (const arg of args) {
    const want = refFn(src, name, arg);
    const got = await compileAndRunFn(src, name, arg);
    const where = `${name}(${show(arg)})`;
    if (want.threw) {
      assert.equal(got.ok, false, `${where}: JavaScript throws ${want.threw}, got ${show(got.value)}`);
      assert.equal(typeof got.error, "string");
      continue;
    }
    assert.equal(got.ok, true, `${where}: expected ${show(want.value)}, got error ${got.error}`);
    if (want.value !== null && typeof want.value === "object") assert.deepEqual(got.value, want.value, where);
    else assert.ok(Object.is(got.value, want.value), `${where}: expected ${show(want.value)}, got ${show(got.value)} (usedJit ${got.usedJit}, ${got.fallbackReason})`);
    assert.equal(got.backend, backend);
    if (engine) assert.equal(got.usedJit, engine === "jit", `${where}: expected it to run in the ${engine}, fallbackReason ${got.fallbackReason}`);
    assert.equal(typeof got.fallbackReason, got.usedJit ? "undefined" : "string", where);
  }
}

// Some transcendental functions round differently in V8, JavaScriptCore and
// Blood. If host rounding differs, require exact parity with the BloodJS VM.
async function checkKernel(code, opts = {}, libm = false, engine = "jit") {
  const want = refKernel(code, opts);
  const got = await runKernel(code, opts);
  assert.equal(got.ok, true, got.error);
  if (libm && !Object.is(got.score, want)) {
    const tolerance = (onBun ? 1e-12 : 4 * Number.EPSILON) * Math.max(1, Math.abs(want));
    assert.ok(Number.isFinite(want) && Math.abs(got.score - want) <= tolerance, `expected ${show(want)}, got ${show(got.score)}\n${code}`);
    const script = code.replace(/export\s+const\s+systems/, "const systems");
    const vm = await evalNative(`"use strict";\n${runSystems}\n${script}\nrunSystems(systems, ${JSON.stringify(opts)})`);
    assert.equal(vm.ok, true, vm.error);
    assert.ok(Object.is(got.score, vm.value), `VM got ${show(vm.value)}, kernel got ${show(got.score)}\n${code}`);
  } else {
    assert.ok(Object.is(got.score, want), `expected ${show(want)}, got ${show(got.score)} (usedJit ${got.usedJit}, ${got.fallbackReason ?? ""})\n${code}`);
  }
  if (engine) assert.equal(got.usedJit, engine === "jit", `expected it to run in the ${engine}: ${got.fallbackReason ?? ""}\n${code}`);
}

const kernel = (body, top = "") => `${top}\nexport const systems = [{ name: "k", run(ctx) {\n${body}\n} }];`;

// ---------------------------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------------------------

const ID = "function f(n) { return n; }";

await test("api: the default export has the named exports", async () => {
  for (const k of ["resolveNativePaths", "isJitAvailable", "compileAndRunFn", "runKernel", "evalNative", "runBenchmarks"]) {
    assert.equal(typeof jit[k], "function", k);
    assert.equal(jit.default[k], jit[k], k);
  }
});

await test("api: resolveNativePaths finds files that exist, and returns the same answer twice", async () => {
  const p = await resolveNativePaths();
  assert.equal(p.platform, `${process.platform}-${process.arch}`);
  for (const k of ["binPath", "dylibPath", "headerPath"]) assert.ok(existsSync(p[k]), `${k}: ${p[k]}`);
  for (const sym of ["bjs_jit_eval_fn_json", "bjs_jit_run_kernel", "bjs_jit_eval_json"]) assert.ok(readFileSync(p.headerPath, "utf8").includes(sym), sym);
  assert.equal(await resolveNativePaths(), p);
});

await test("api: a compiled call reports usedJit, timings, the backend, and no fallbackReason", async () => {
  const r = await compileAndRunFn("function sq(n) { return n * n; }", "sq", 12);
  assert.deepEqual(Object.keys(r).sort(), ["backend", "compileUs", "ok", "runUs", "usedJit", "value"]);
  assert.deepEqual([r.ok, r.value, r.usedJit, r.backend], [true, 144, true, backend]);
  assert.ok(r.compileUs > 0 && r.runUs >= 0);
});

await test("api: fallbackReason tells an argument, a construct, and a run-time value apart", async () => {
  const reason = async (src, arg) => (await compileAndRunFn(src, "f", arg)).fallbackReason;
  assert.match(await reason(ID, 1.5), /argument is not an integer/);
  assert.match(await reason(ID, 2 ** 53 + 2), /argument is not an integer/);
  assert.match(await reason("function f(n) { return Math.abs(n); }", 1), /unsupported/);
  assert.match(await reason("function f(n) { return n / 2; }", 3), /not an exact integer/);
  assert.match(await reason("function f(a, b) { return a; }", 3), /missing arguments/);
  assert.match(await reason("const f = (n) => n;", 3), /top-level statement/);
});

await test("api: arg0 is converted with Number()", async () => {
  for (const [arg, want] of [["12", 12], [" 0x10 ", 16], ["abc", NaN], ["", 0], [null, 0], [undefined, NaN], [true, 1], [12n, 12], [{}, NaN], [[7], 7]]) {
    const r = await compileAndRunFn(ID, "f", arg);
    assert.ok(r.ok && Object.is(r.value, want), `${show(arg)} -> ${show(r.value)}`);
  }
});

await test("api: every kind of number survives the way in and out", async () => {
  await checkFn(ID, "f", [0, -0, 1, -1, 0.1, -1e-7, 5e-324, 1e21, 123456789012345680000, 1.7976931348623157e308, 2 ** 53, -(2 ** 53), 2 ** 53 + 2, 2 ** 63, NaN, Infinity, -Infinity]);
});

await test("api: a missing function, a syntax error and a throw resolve to { ok: false, error }", async () => {
  for (const [src, name] of [[ID, "g"], ["function f(n) { return n", "f"], ["function f(n) { throw new Error('x'); }", "f"], ["", "f"], ["class f {}", "f"], ["const f = 5;", "f"], ["function f(n) { return n.a.b; }", "f"], [ID + " /* open", "f"]]) {
    const r = await compileAndRunFn(src, name, 1);
    assert.deepEqual(Object.keys(r).sort(), ["error", "ok"], src);
    assert.equal(r.ok, false);
    assert.ok(r.error.length > 0);
  }
});

await test("api: a function name cannot smuggle in code", async () => {
  for (const name of ["", " f", "f ", "f)(", "f(1);f", "f.name", "1f", "f\n", "f;", "`f`", "f//"]) assert.equal((await compileAndRunFn(ID, name, 1)).ok, false, JSON.stringify(name));
});

await test("api: failures leave no state behind for the next call", async () => {
  await compileAndRunFn("let leak = 7; function f(n) { throw n; }", "f", 1);
  assert.equal((await compileAndRunFn("function f(n) { return typeof leak; }", "f", 1)).value, "undefined");
  assert.equal((await compileAndRunFn("let c = 0; function f(n) { return ++c; }", "f", 1)).value, 1);
  assert.equal((await compileAndRunFn("let c = 0; function f(n) { return ++c; }", "f", 1)).value, 1);
});

await test("api: results larger than the first 64 KB buffer come back whole", async () => {
  const r = await compileAndRunFn("function f(n) { let s = ''; for (let i = 0; i < n; i++) s += 'é' + i + ','; return s; }", "f", 20000);
  let want = "";
  for (let i = 0; i < 20000; i++) want += "é" + i + ",";
  assert.ok(r.ok && r.value === want, r.error ?? `length ${r.value?.length}, want ${want.length}`);
});

await test("api: a 200 KB source compiles", async () => {
  const r = await compileAndRunFn(`/* ${"x".repeat(200000)} */ function f(n) { return n + 1; } // trailing comment`, "f", 1);
  assert.deepEqual([r.value, r.usedJit], [2, true]);
});

await test("api: large UTF-8 programs keep their evaluation limits and kernel arguments", async () => {
  const pad = `/* ${"界".repeat(50000)} */ `;
  assert.equal((await evalNative(pad + "'café'")).value, "café");
  assert.match((await evalNative(pad + "while (true) {}", { maxSteps: 1234 })).error, /StepBudgetExceeded \{ limit: 1234 \}/);
  const r = await runKernel(pad + kernel("ctx.hud.score = ctx.transforms.length + ctx.tick + ctx.dt;"), { entities: 2, frames: 3, dt: 0.5 });
  assert.equal(r.score, 27.5); // 24 transform slots + tick 3 + dt
});

await test("api: a source with an embedded NUL reaches the evaluator intact", async () => {
  assert.equal((await evalNative("'a\0b'.length")).value, 3);
});

await test("api: runaway recursion ends with an error instead of a crash", async () => {
  for (const src of ["function f(n) { return 1 + f(n + 1); }", "function f(n) { return f(n) + f(n); }", "function f(n) { return f(n + 0.5); }"]) assert.equal((await compileAndRunFn(src, "f", 1)).ok, false, src);
});

await test("api: runKernel result fields and default options", async () => {
  const r = await runKernel(kernel("ctx.hud.score = ctx.transforms.length * 1000 + ctx.tick * 100 + (ctx.dt > 0.0166 && ctx.dt < 0.0167 ? 1 : 0);"));
  assert.deepEqual([r.ok, r.score, r.usedJit, r.backend], [true, 12101, true, backend]);
  for (const k of ["compileUs", "totalUs", "perFrameUs"]) assert.equal(typeof r[k], "number", k);
  assert.ok(r.compileUs > 0);
});

await test("api: runKernel entities, frames and dt; zero means one, a non-finite dt means 1/60", async () => {
  const src = kernel("ctx.hud.score = ctx.transforms.length * 100 + ctx.tick * 10 + ctx.dt;");
  const run = async (o) => (await runKernel(src, o)).score;
  assert.equal(await run({ entities: 7, frames: 3, dt: 0.5 }), 8430.5);
  assert.equal(await run({ entities: 0, frames: 0, dt: 0.5 }), 1210.5);
  assert.equal(await run({ entities: 2, frames: 2, dt: -0.25 }), 2419.75);
  for (const dt of [NaN, Infinity, -Infinity]) assert.ok(Math.abs((await run({ dt })) - 1210.016667) < 1e-3, String(dt));
});

await test("api: runKernel reports kernels that do not load or that throw", async () => {
  for (const src of ["export const systems = [{ run(ctx) {", kernel("throw new Error('bad');"), kernel("missing();"), "export const systems = 5;", kernel("ctx.nope.x = 1;")]) {
    const r = await runKernel(src);
    assert.deepEqual([r.ok, typeof r.error], [false, "string"], src);
  }
});

await test("api: a module without a system scores 0 in the VM", async () => {
  for (const src of ["", "const x = 1;", "export const systems = [];", "export const other = [{ run(ctx) { ctx.hud.score = 5; } }];"]) {
    const r = await runKernel(src);
    assert.deepEqual([r.ok, r.score, r.usedJit], [true, 0, false], src);
  }
});

await test("api: NaN, Infinity and -0 scores are returned as numbers", async () => {
  for (const [expr, want] of [["0 / z", NaN], ["1 / z", Infinity], ["-1 / z", -Infinity], ["-(z * 1.5)", -0]]) {
    const r = await runKernel(kernel(`ctx.hud.score = ${expr};`, "let z = 0.0;"));
    assert.ok(Object.is(r.score, want), `${expr} -> ${show(r.score)}`);
  }
});

await test("api: arguments are converted and checked the same way on both backends", async () => {
  const src = kernel("ctx.hud.score = ctx.transforms.length + ctx.tick * 1000 + ctx.dt;");
  assert.equal((await runKernel(src, { entities: "2", frames: "3", dt: "0.5" })).score, 3024.5);
  assert.ok(Object.is((await runKernel(kernel("ctx.hud.score = ctx.dt;"), { dt: -0 })).score, -0));
  for (const o of [{ entities: -1 }, { entities: 2.5 }, { entities: 1_000_001 }, { frames: NaN }, { frames: 2 ** 32 }, { entities: Symbol() }, { dt: Symbol() }]) {
    const r = await runKernel(src, o);
    assert.deepEqual([r.ok, typeof r.error], [false, "string"]);
  }
  assert.equal((await compileAndRunFn(ID, "f", Symbol())).ok, false);
});

await test("api: results of several megabytes", async () => {
  const r = await compileAndRunFn('function f(n) { return "x".repeat(n); }', "f", 3_000_000);
  assert.equal(r.ok && r.value.length, 3_000_000, r.error);
  const e = await evalNative('"x".repeat(3000000)');
  assert.equal(e.ok && e.value.length, 3_000_000, e.error);
});

await test("api: programs that JavaScript rejects are errors", async () => {
  assert.equal((await compileAndRunFn(`${ID} function g() { let a = 1; let a = 2; }`, "f", 1)).ok, false);
  assert.equal((await compileAndRunFn("function f(n) { let n = 3; return n; }", "f", 1)).ok, false);
  for (const word of ["typeof", "if", "new", "return"]) assert.equal((await compileAndRunFn(ID, word, 1)).ok, false, word);
  assert.equal((await runKernel(kernel("ctx.hud.score = 1;", "function g() { let a; let a; }"))).ok, false);
});

await test("api: a property of a typed array that is no element is left to the VM", async () => {
  const r = await compileAndRunFn("function f(n) { const a = new Int32Array(4); a[a[9]] = n; return a[a[9]]; }", "f", 7);
  assert.equal(r.value, 7);
  assert.equal(r.usedJit, false);
});

await test("api: evalNative values, errors and limits", async () => {
  assert.equal((await evalNative("undefined")).value, undefined);
  assert.equal((await evalNative("const a = {}; a.a = a; a")).ok, false);
  assert.deepEqual(await evalNative("({ a: [1, 'x', null], b: { c: true } })"), { ok: true, value: { a: [1, "x", null], b: { c: true } }, backend });
  assert.equal((await evalNative("'undefined'")).value, "undefined");
  assert.equal((await evalNative("'  padded  '")).value, "  padded  ");
  assert.equal((await evalNative("'é'.repeat(50000)")).value.length, 50000);
  assert.match((await evalNative("null.x")).error, /TypeError/);
  assert.match((await evalNative("1 +")).error, /Syntax/);
  assert.match((await evalNative("while (true) {}", { maxSteps: 1000 })).error, /StepBudgetExceeded \{ limit: 1000 \}/);
  assert.match((await evalNative("let s = 'x'; while (true) s += s;", { maxMemoryBytes: 1 << 20 })).error, /MemoryLimitExceeded/);
  assert.match((await evalNative("const f = (n) => f(n + 1); f(0)")).error, /StackOverflow/);
  assert.equal((await evalNative("const f = (n) => n ? f(n - 1) : 0; f(9000)")).value, 0);
  // Limits past u32 are clamped, not wrapped to a tiny number.
  assert.equal((await evalNative("let s = 0; for (let i = 0; i < 5000; i++) s += i; s", { maxSteps: 2 ** 32 + 1, maxMemoryBytes: 2 ** 43 })).value, 12497500);
});

await test("api: runBenchmarks returns 17 rows, all compiled", async () => {
  const rows = await runBenchmarks();
  assert.equal(rows.length, 17);
  for (const r of rows) assert.ok(r.active && r.p50Us > 0 && r.compileUs > 0 && r.hmrUs > 0, JSON.stringify(r));
  assert.equal(new Set(rows.map((r) => r.name)).size, 17);
});

// ---------------------------------------------------------------------------------------------------------
// Functions: [name, engine expected, source of `f`, arguments]
// ---------------------------------------------------------------------------------------------------------

const MAX = 2 ** 53;
const FN_CASES = [
  // Integers at the edge of what a double can hold
  ["n + 1 past 2^53 rounds like a double", null, "function f(n) { return n + 1; }", [MAX - 1, MAX, -MAX, -MAX - 2]],
  ["n + 2 - 2 loses the bit JavaScript loses", null, "function f(n) { return n + 2 - 2; }", [MAX - 1, MAX - 2, -MAX + 1]],
  ["a product on either side of 2^53", null, "function f(n) { return n * n; }", [94906265, 94906266, 94906267, -94906267, 3037000500, 4294967296]],
  ["a product that overflows 64 bits", "vm", "function f(n) { return n * n * n * n; }", [100000, -99999, 65537]],
  ["factorial leaves the exact range at 19", null, "function f(n) { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }", [0, 1, 18, 19, 25, 171]],
  ["powers of two by doubling", null, "function f(n) { let r = 1; while (n > 0) { r += r; n--; } return r; }", [0, 31, 52, 53, 54, 64]],
  ["subtraction reaching -2^53", null, "function f(n) { let r = 0; for (let i = 0; i < 3; i++) r -= n; return r; }", [3002399751580331, 3002399751580330, 3002399751580329]],
  // Signed zero
  ["-n of zero", null, "function f(n) { return -n; }", [0, 5, -5]],
  ["0 * negative, both ways round", null, "function f(n) { return n * -5; }", [0, 3, -3]],
  ["negative * 0 from a variable", null, "function f(n) { const z = n - n; return n * z; }", [-4, 4, 0]],
  ["a negative dividend with remainder zero", null, "function f(n) { return n % 4; }", [-8, -7, 8, 7, 0]],
  ["0 / negative", null, "function f(n) { return 0 / n; }", [-3, 3, 0]],
  ["-0 disappears in + 0 and | 0", null, "function f(n) { return (-n + 0) + (-n | 0); }", [0, 1]],
  ["rounding compound assignment keeps -0", null, "function f(n) { let r = n; r *= -1; return r; }", [0, 7]],
  // Division and remainder
  ["exact quotients stay native", "jit", "function f(n) { return n / 7; }", [49, -49, 7007]],
  ["inexact quotients", "vm", "function f(n) { return n / 7; }", [50, -1, 1]],
  ["division by zero", "vm", "function f(n) { return n / (n - n); }", [5, -5, 0]],
  ["(a / b) | 0 truncates toward zero", "jit", "function f(n) { return ((n / 7) | 0) * 100 + ((n / -7) | 0); }", [50, -50, 0, 6, -6]],
  ["(a / b) | 0 wraps to int32", "jit", "function f(n) { return (n / 3) | 0; }", [MAX, -MAX, 3 * 2 ** 31, 3 * 2 ** 31 - 1, 3 * 2 ** 32 + 5]],
  ["(a / 0) | 0 is zero", "jit", "function f(n) { return ((n / 0) | 0) + 1; }", [5, -5, 0]],
  ["remainder by a negative number", "jit", "function f(n) { return n % -5; }", [13, -13, 4]],
  ["remainder by zero", "vm", "function f(n) { return n % 0; }", [13, -13, 0]],
  ["remainder of 2^53", "jit", "function f(n) { return n % 1000003; }", [MAX, MAX - 1, -MAX]],
  // Bitwise operators work on the low 32 bits
  ["shift counts are taken modulo 32", "jit", "function f(n) { return (1 << n) ^ (-1 >>> n) ^ (n >> n); }", [0, 1, 31, 32, 33, 63, 64, -1, 4294967297]],
  ["ToInt32 of large integers", "jit", "function f(n) { return n | 0; }", [2147483647, 2147483648, 4294967295, 4294967296, -2147483649, MAX - 1, -MAX + 1]],
  ["ToUint32 of large integers", "jit", "function f(n) { return n >>> 0; }", [-1, -2147483648, 4294967296, 2 ** 40 + 5, -(2 ** 40) - 5]],
  ["~, & and ^ mix signed and unsigned", "jit", "function f(n) { return ((~n & 0xffff) ^ (n >>> 4)) - (n & -16); }", [0, 1, -1, 65535, 65536, 3000000000]],
  ["& with a literal above int32", "jit", "function f(n) { return n & 0xffffffff; }", [-1, 5, 2 ** 40 - 1]],
  ["popcount with masks and shifts", "jit", "function f(n) { let x = n | 0; x = x - ((x >>> 1) & 0x55555555); x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); x = (x + (x >>> 4)) & 0x0f0f0f0f; return (x * 0x01010101) >>> 24; }", [0, 1, 255, -1, 0x12345678]],
  ["xorshift32, 100 rounds", "jit", "function f(n) { let x = n | 0; for (let i = 0; i < 100; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; } return x >>> 0; }", [1, 2463534242, -7]],
  ["a 32-bit LCG with a split multiply", "jit", "function f(n) { let s = n >>> 0; for (let i = 0; i < 50; i++) { const lo = (s & 0xffff) * 1103515245; const hi = ((s >>> 16) * 1103515245) & 0xffff; s = (lo + hi * 65536 + 12345) >>> 0; } return s; }", [1, 42, 4294967295]],
  ["compound shifts and masks", "jit", "function f(n) { let a = n; a <<= 3; a |= 5; a >>= 1; a &= 0xfff; a ^= 0x111; a >>>= 1; return a; }", [0, 77, -77, 123456789]],
  // Control flow
  ["gcd", "jit", "function f(n) { let a = n; let b = 360; while (b !== 0) { const t = a % b; a = b; b = t; } return a; }", [84, 1071, 0, 7]],
  ["collatz length, two exits", "jit", "function f(n) { let c = 0; while (true) { if (n === 1) break; if (c > 500) return -1; if (n % 2 === 0) n = n / 2; else n = 3 * n + 1; c++; } return c; }", [1, 27, 97, 871]],
  ["break and continue in nested loops", "jit", "function f(n) { let s = 0; for (let i = 0; i < n; i++) { if (i % 3 === 0) continue; for (let j = 0; ; j++) { if (j > i) break; if (j === 2) continue; s += i * j; } } return s; }", [0, 1, 20]],
  ["for with an empty head", "jit", "function f(n) { let i = 0; for (;;) { i += 3; if (i > n) return i; } }", [0, 10, 100]],
  ["short circuits in conditions", "jit", "function f(n) { let s = 0; for (let i = -5; i < n; i++) { if (i > 0 && 12 % i === 0 || i === 0) s += i * 10 + 1; if (!(i < 3 || i > 6)) s += 1000; } return s; }", [0, 13]],
  ["&& guards a remainder by zero", "jit", "function f(n) { return n !== 0 && 100 % n === 0 ? 1 : 2; }", [0, 7, 10]],
  ["nested conditional expressions", "jit", "function f(n) { return n < 0 ? (n < -10 ? 1 : 2) : n === 0 ? 3 : n > 10 ? (n & 1 ? 4 : 5) : 6; }", [-11, -1, 0, 5, 11, 12]],
  ["numbers used as conditions", "jit", "function f(n) { let c = 0; if (n) c += 1; if (!n) c += 2; if (n - 3) c += 4; while (n & 7) { n--; c += 8; } return c; }", [0, 3, 12]],
  ["comparisons against 2^32 and negative bounds", "jit", "function f(n) { return (n < 4294967296 ? 1 : 0) + (n >= -4096 ? 2 : 0) + (n != 4095 ? 4 : 0) + (n <= 4096 ? 8 : 0); }", [4294967295, 4294967296, -4096, -4097, 4095, 4096, 4097]],
  ["a loop that never runs, and a loop that counts down", "jit", "function f(n) { let s = 1; for (let i = 10; i < n; i++) s = 0; for (let i = n; i > 0; i -= 2) s = s * 2 + i; return s; }", [0, 5, 10]],
  ["falling off the end returns undefined", "vm", "function f(n) { if (n > 5) { n = 0; } }", [1, 9]],
  ["return without a value", null, "function f(n) { if (n > 5) return; return n; }", [1, 9]],
  ["digital root: the parameter is reassigned in a loop", "jit", "function f(n) { let d = 0; while (n > 9) { let s = 0; while (n > 0) { s += n % 10; n = (n - n % 10) / 10; } n = s; d++; } return n * 10 + d; }", [0, 9, 987654321]],
  // Scope
  ["the same name in two sibling blocks", "jit", "function f(n) { let s = 0; { const a = n; s += a; } { const a = n * 2; s += a; } for (let i = 0; i < 2; i++) s += i; for (let i = 5; i < 7; i++) s += i; return s; }", [0, 4]],
  ["shadowing in an inner block", null, "function f(n) { let a = n; { let a = 100; a += 1; n += a; } return a * 1000 + n; }", [1]],
  ["var is shared by the whole function", null, "function f(n) { var a = 1; for (var i = 0; i < n; i++) { var a = i * 2; } return a * 100 + i; }", [0, 4]],
  ["var is undefined before its declaration", "vm", "function f(n) { const t = typeof v; if (n > 0) { var v = 5; } return t + v; }", [0, 1]],
  ["reading a let too early throws", "vm", "function f(n) { const a = b; let b = n; return a; }", [1]],
  ["assigning a const throws", "vm", "function f(n) { const a = n; a += 1; return a; }", [1]],
  ["a throw in dead code never happens", null, "function f(n) { if (n > 100) { const a = 1; a = 2; } return n; }", [1, 101]],
  ["module variables and closures", "vm", "let k = 3; const add = (a) => a + k; function f(n) { k += n; return add(n); }", [4]],
  ["a later statement replaces the function", "vm", "function f(n) { return n + 1; } f = (n) => n * 100;", [4]],
  ["the last of two declarations wins", "vm", "function f(n) { return 1; } function f(n) { return 2; }", [4]],
  ["defaults apply to missing arguments", "vm", "function f(n, m = n * 2, k) { return [n, m, k === undefined]; }", [4]],
  ["rest parameters and arguments", "vm", "function f(...a) { return a.length + '/' + a[0]; }", [4]],
  // Recursion
  ["fib in its two spellings", "jit", "function f(n) { if (n <= 1) return n; return f(n - 1) + f(n - 2); }", [-3, 0, 1, 2, 5, 6, 20]],
  ["fib as a conditional with braces", "jit", "function f(n) { return n <= 1 ? n : f(n - 1) + f(n - 2); }", [-1, 1, 7, 19]],
  ["fib-like with a larger base case", "jit", "function f(n) { if (n <= 3) { return n; } return f(n - 2) + f(n - 4); }", [-5, 3, 4, 7, 8, 30]],
  ["fib-like whose steps jump below zero", "jit", "function f(n) { if (n <= 2) return n; return f(n - 7) + f(n - 5); }", [2, 3, 6, 10, 40]],
  ["fib-like with equal steps", "jit", "function f(n) { if (n <= 0) return n; return f(n - 1) + f(n - 1); }", [0, 5, 12]],
  ["recursion that is not additive", "jit", "function f(n) { if (n <= 1) return 1; return f(n - 1) * 2 - f(n - 2); }", [0, 1, 2, 15]],
  ["locals survive a recursive call", "jit", "function f(n) { if (n <= 0) return 1; let a = n * 3; const b = f(n - 1); a = a + b * 2; return (a + b + f(n - 3)) % 100003; }", [0, 1, 6, 16]],
  ["recursion inside a deep expression", "jit", "function f(n) { return n < 2 ? n : n * 2 + (n - 1 - (f(n - 2) - (n & f(n - 1)))); }", [0, 2, 9, 14]],
  ["recursion used as a condition and as an index", "jit", "function f(n) { if (n < 1) return 0; if (f(n - 1) % 2) return n; return n + 1; }", [0, 1, 2, 11]],
  ["recursion 1000 deep, and too deep for the native stack", null, "function f(n) { return n === 0 ? 0 : 1 + f(n - 1); }", [10, 1000, 1500]],
  ["mutual recursion", "vm", "function f(n) { return n === 0 ? 1 : g(n - 1); } function g(n) { return n === 0 ? 0 : f(n - 1); }", [0, 7, 10]],
  // Typed arrays
  ["sieve", "jit", "function f(N) { const s = new Uint8Array(N + 1); s.fill(1); s[0] = 0; s[1] = 0; for (let p = 2; p * p <= N; p++) { if (s[p]) { for (let m = p * p; m <= N; m += p) s[m] = 0; } } let c = 0; for (let i = 2; i <= N; i++) c += s[i]; return c; }", [1, 2, 3, 30, 31, 63, 64, 97, 1000, 10007]],
  ["a strided store, every stride", "jit", "function f(n) { const a = new Uint8Array(200); a.fill(3); for (let i = 1; i <= 190; i += n) a[i] = 0; let h = 7; for (let i = 0; i < 200; i++) h = (h * 31 + a[i]) % 1000003; return h; }", [1, 2, 3, 4, 7, 63, 64, 190, 500]],
  ["a strided store that runs past the end", "jit", "function f(n) { const a = new Uint8Array(70); for (let i = 0; i < n; i += 2) a[i] = 9; let h = 0; for (let i = 0; i < 70; i++) h = (h * 3 + a[i]) % 65521; return h; }", [0, 1, 33, 69, 70, 71, 200]],
  ["a strided store that starts below zero", "jit", "function f(n) { const a = new Uint8Array(40); for (let i = n; i < 40; i += 3) a[i] = 1; let s = 0; for (let i = 0; i < 40; i++) s = (s * 2 + a[i]) % 9973; return s; }", [-5, -1, 0, 39, 40]],
  ["store values wrap to a byte", null, "function f(n) { const a = new Uint8Array(3); for (let i = 0; i < 3; i += 1) a[i] = 511; a[1] = n; a[2] = -n; return a[0] * 65536 + a[1] * 256 + a[2]; }", [0, 1, 255, 256, 300, MAX - 1]],
  ["summing bytes in every tail length", "jit", "function f(n) { const a = new Uint8Array(700); a.fill(255); a[n] = 1; let s = 5; for (let i = 3; i < n; i++) s += a[i]; return s; }", [0, 3, 4, 66, 67, 68, 130, 131, 515, 516, 699]],
  ["a byte sum that reads one past the end", "vm", "function f(n) { const a = new Uint8Array(n); a.fill(2); let s = 0; for (let i = 0; i <= n; i++) s += a[i]; return s; }", [0, 3, 64]],
  ["a byte sum into a negative accumulator, and up to 2^53", null, "function f(n) { const a = new Uint8Array(100); a.fill(200); let s = n; for (let i = 0; i <= 99; i++) s += a[i]; return s; }", [-30000, 0, MAX - 20000]],
  ["the sum range depends on another variable", "jit", "function f(n) { const a = new Uint8Array(128); for (let i = 0; i < 128; i++) a[i] = i * 3; let t = 0; for (let k = 0; k < n; k++) { for (let i = k; i < n; i++) t += a[i]; } return t; }", [0, 1, 100, 128]],
  ["prefix sums in an Int32Array wrap", "jit", "function f(n) { const a = new Int32Array(64); a[0] = n; for (let i = 1; i < 64; i++) a[i] = a[i - 1] * 2 + i; let x = 0; for (let i = 0; i < 64; i++) x ^= a[i]; return x; }", [1, -1, 123456789]],
  ["Int32Array fill truncates", "jit", "function f(n) { const a = new Int32Array(37); a.fill(n); return a[0] + a[36]; }", [5, -1, 2147483648, 4294967301]],
  ["reads outside the array are undefined", "vm", "function f(n) { const a = new Int32Array(8); return a[n]; }", [8, -1, 100, 4294967296]],
  ["writes outside the array are ignored", "jit", "function f(n) { const a = new Int32Array(8); a[n] = 7; a[2] = 1; let s = a.length * 100; for (let i = 0; i < 8; i++) s += a[i]; return s; }", [0, 2, 7, 8, -1, 4294967296, -4294967294]],
  ["array lengths: zero, negative, fractional, huge", null, "function f(n) { const a = new Uint8Array(n / 2); a[0] = 4; return a.length * 10 + (a.length > 0 ? a[0] : 0); }", [0, 2, 9, -2, 2400000]],
  ["arrays declared in a loop start at zero", null, "function f(n) { let s = 0; for (let i = 0; i < n; i++) { const a = new Int32Array(100); s += a[i % 100]; a[i % 100] = 9; a.fill(i); } return s; }", [5, 3000]],
  ["two arrays do not overlap", "jit", "function f(n) { const a = new Uint8Array(n); const b = new Int32Array(n); const c = new Uint8Array(n); a.fill(1); c.fill(3); b.fill(-2); let s = 0; for (let i = 0; i < n; i++) s = (s * 7 + a[i] + b[i] * 10 + c[i] * 100 + 100000) % 1000003; return s; }", [1, 63, 64, 65, 129]],
  ["insertion sort", "jit", "function f(n) { const a = new Int32Array(n); let x = 12345; for (let i = 0; i < n; i++) { x = (x * 1103 + 12345) % 65536; a[i] = x - 30000; } for (let i = 1; i < n; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; } let h = 0; for (let i = 0; i < n; i++) h = (h * 31 + a[i] + 40000) % 1000003; return h; }", [1, 2, 50, 120]],
  ["knapsack over a table", "jit", "function f(n) { const best = new Int32Array(n + 1); for (let w = 1; w <= 9; w++) { for (let c = n; c >= w; c--) { const t = best[c - w] + w * w - w; if (t > best[c]) best[c] = t; } } return best[n]; }", [0, 1, 17, 45, 60]],
  ["binary search", null, "function f(n) { const a = new Int32Array(100); for (let i = 0; i < 100; i++) a[i] = i * i; let lo = 0; let hi = 99; while (lo <= hi) { const mid = (lo + hi) >> 1; if (a[mid] === n) return mid; if (a[mid] < n) lo = mid + 1; else hi = mid - 1; } return -lo - 1; }", [-1, 0, 49, 50, 9801, 9802]],
  ["an array index computed from an array", "jit", "function f(n) { const p = new Uint8Array(16); for (let i = 0; i < 16; i++) p[i] = (i * 7 + 3) % 16; let x = n & 15; let c = 0; while (c < 40) { x = p[p[x]]; c += 1 + (p[x] & 1); } return x * 100 + c; }", [0, 5, 15]],
  ["two arrays in the same function sum with a guard", "jit", "function f(n) { const a = new Uint8Array(65); const b = new Uint8Array(65); for (let i = 0; i < 65; i += 2) a[i] = 1; for (let i = 0; i < 65; i += 3) b[i] = 1; let s = 0; for (let i = 0; i <= 64; i++) s += a[i]; for (let i = n; i <= 64; i++) s += b[i]; return s; }", [0, 1, 64, 65]],
  // More locals than registers
  ["ten locals and an array", "jit", "function f(n) { const t = new Uint8Array(8); let a = n; let b = a + 1; let c = b * 2; let d = c - a; let e = d ^ b; let g = e | 1; let h = g + d; let i = h % 97; for (let k = 0; k < 8; k++) { t[k] = i + k; a += t[k]; b ^= a; c -= b; d += c & 7; e = e * 3 % 101; g += e; h ^= g; i = (i + h) & 63; } return (a ^ b ^ c ^ d ^ e ^ g ^ h ^ i) + a; }", [0, 9, -9, 1000]],
  ["24 locals in an adaptive frame", "jit", `function f(n) { ${Array.from({ length: 24 }, (_, i) => `let v${i} = n + ${i};`).join(" ")} return ${Array.from({ length: 24 }, (_, i) => `v${i}`).join(" * 2 + ")}; }`, [0, 3]],
  ["locals exceed the leaf frame", "vm", `function f(n) { ${Array.from({ length: 530 }, (_, i) => `let v${i} = n + ${i};`).join(" ")} return v0 + v529; }`, [0, 3]],
  ["an expression deeper than the registers", null, "function f(n) { return n - (n * 2 - (n * 3 - (n * 4 - (n * 5 - (n * 6 - (n * 7 - (n * 8 - (n * 9 - (n * 10 - (n * 11 - (n * 12 - (n * 13 - (n * 14 - n * 15))))))))))))); }", [1, -7]],
  // Things only the VM does, through this API
  ["values JSON can carry", "vm", "function f(n) { return [true, false, null, 's\"\\u2028\\n😀\\u0000', { a: { b: [n, 0.1] }, 'k-1': '' }, [], {}][n]; }", [0, 1, 2, 3, 4, 5, 6]],
  ["floating point stays exact", "vm", "function f(n) { let x = n; for (let i = 0; i < 50; i++) x = 3.9 * x * (1 - x); return x; }", [0.1, 0.123456789, 0.5]],
  ["a boolean result is not a number", "vm", "function f(n) { return n > 3; }", [1, 5]],
  ["&& and || return an operand", "vm", "function f(n) { return (n && 5) + (n || 7); }", [0, 2]],
  ["try, catch and finally", "vm", "function f(n) { let log = ''; try { try { if (n) throw new RangeError('r' + n); log += 'a'; } finally { log += 'b'; } } catch (e) { log += e.name + e.message; } return log; }", [0, 1]],
  // Names that mean something else than they seem to
  ["a var declared in a branch that doesn't run", null, "function f(n) { if (n > 5) var y = 2; return y; }", [1, 9]],
  ["a var declared in a loop that doesn't run", null, "function f(n) { for (let i = 0; i < n; i++) { var y = i; } return y; }", [0, 3]],
  ["let and var with the same name", null, "function f(n) { { var b = 1; } let b = 2; return b; }", [0]],
  ["a parameter named like an array type", null, "function f(Uint8Array) { const a = new Uint8Array(3); return a.length; }", [0]],
  ["switch with fallthrough", "vm", "function f(n) { let s = 0; switch (n) { case 1: s += 1; case 2: s += 2; break; default: s += 100; case 3: s += 3; } return s; }", [1, 2, 3, 4]],
];

for (const [name, engine, src, args] of FN_CASES) await test(`fn: ${name}`, () => checkFn(src, "f", args, engine));

// ---------------------------------------------------------------------------------------------------------
// Kernels: [name, module-level code, body of run(ctx), { entities, frames, dt, libm, engine }]
// ---------------------------------------------------------------------------------------------------------

const F = (n, len = 40) => `const ${n} = new Float32Array(${len});`;
const RAMP = "for (let i = 0; i < 40; i++) { A[i] = (i * 7) % 16 * 0.5 - 3; B[i] = (i * 5) % 11 * 0.25; }\n";
const HASH = (a, len = 40) => `for (let i = 0; i < ${len}; i++) h = (h * 3 + (${a}[i] >= -9000 ? ${a}[i] : 77)) % 1021;\n`;
const SCORE = (...arrs) => "\nlet h = 1.5;\n" + arrs.map((a) => HASH(a)).join("") + "ctx.hud.score = h;";

const KERNEL_CASES = [
  // Loop shapes: NEON part, tail, start offset
  ["a loop with every tail length", F("A"), [16, 17, 18, 19].map((n) => `for (let i = 0; i < ${n}; i++) A[i] = A[i] * 2 + i;`).join("\n") + SCORE("A")],
  ["a loop that does not start at zero", F("A"), "for (let i = 3; i < 38; i++) A[i] = i * 0.5;\nfor (let i = 5; i < 25; i++) A[i] += 0.25;" + SCORE("A")],
  ["a loop longer than its array", F("A"), "let s = 0.5; for (let i = 0; i < 50; i++) A[i] = i; for (let i = 0; i < 50; i++) s += (A[i] || 0.25);\nctx.hud.score = s;"],
  ["a constant expression as the bound", "const W = 5; const H = 4; " + F("A", "W * H"), "let s = 0; for (let i = 0; i < W * H; i++) { A[i] = i; s += i; } for (let i = 0; i < A.length; i++) s += A[i] * 2;\nctx.hud.score = s;"],
  ["reductions with += and -=, some of them conditional", F("A") + F("B"), RAMP + "let s = 0.5; let c = 0; let d = 0.0; for (let i = 0; i < 40; i++) { s += A[i] * B[i]; if (A[i] > B[i]) c++; else d -= A[i]; if (i % 4 === 1) c += i; }\nctx.hud.score = s * 100 + c * 7 + d;"],
  ["a value carried from one iteration to the next", F("A"), "let prev = 1.0; let s = 0.0; for (let i = 0; i < 32; i++) { const x = prev * 0.5 + i; prev = x > 20 ? x - 20 : x; s += prev > 10 ? 1 : 0; A[i] = i; }\nfor (let i = 1; i < 32; i++) A[i] = A[i - 1] + A[i];\nctx.hud.score = s * 1000 + A[31];"],
  ["reading elements a previous iteration wrote", F("A") + F("B"), RAMP + "for (let i = 0; i < 40; i++) A[i] = A[39 - i] + 1;\nfor (let i = 0; i < 40; i++) B[i] = B[20];\nfor (let i = 0; i < 40; i++) { A[3] = i; B[i] += A[3]; }" + SCORE("A", "B")],
  ["base + i indexing inside a grid", F("A"), "for (let y = 0; y < 2; y++) { const r = y * 20; for (let i = 0; i < 20; i++) A[r + i] = i + y * 32; }\nfor (let y = 0; y < 2; y++) { const r = y * 20; for (let i = 0; i < 20; i++) A[r + i] = A[r + i] * 0.5; }" + SCORE("A")],
  ["base + i + k leaves the array on both sides", F("A") + F("B"), RAMP + "let s = 0.0; for (let y = 0; y < 3; y++) { const r = y * 16; for (let i = 0; i < 16; i++) { B[r + i - 2] = A[r + i + 1]; } }" + SCORE("B")],
  ["break and continue", F("A") + F("B"), RAMP + "let s = 0.0; for (let i = 0; i < 40; i++) { if (A[i] < 0) continue; if (i > 29) break; s += A[i]; }\nlet k = 0; while (k < 100) { k += 7; if (k % 2) continue; if (k > 60) break; s += k; }\nctx.hud.score = s;"],
  ["nested loops with a triangle bound", "", "let s = 0; for (let i = 0; i < 20; i++) { for (let j = i; j < 20; j++) { if ((i ^ j) & 1) s += j - i; } }\nctx.hud.score = s;"],
  // Conditions evaluated four lanes at a time
  ["if / else if / else per lane", F("A") + F("B"), RAMP + "for (let i = 0; i < 40; i++) { if (A[i] < -1) { B[i] = 1; } else if (A[i] < 1.5) { B[i] = B[i] * 2; } else { B[i] -= 3; } }" + SCORE("B")],
  ["nested ifs with locals in both branches", F("A") + F("B"), RAMP + "let s = 0.0; for (let i = 0; i < 40; i++) { let v = A[i]; if (B[i] > 0.5) { const w = v * 2; if (w > 2) { v = w; s += 1; } else { v = -w; } s += v; } else { v += 8; if (v > 9) s -= v; } A[i] = v; }\nctx.hud.score = s;"],
  ["&&, || and ! per lane", F("A") + F("B"), RAMP + "let s = 0.0; for (let i = 0; i < 40; i++) { if ((A[i] > 0 && B[i] < 2) || !(i < 30)) s += i; if (!(A[i] > 0 || B[i] > 1) && i !== 5) s += 0.5; }\nctx.hud.score = s;"],
  ["conditional expressions nested in arithmetic", F("A") + F("B"), RAMP + "for (let i = 0; i < 40; i++) A[i] = (i % 15 === 0 ? 15 : i % 5 === 0 ? 5 : i % 3 === 0 ? 3 : 1) + (A[i] > B[i] ? A[i] : B[i]) * 2;" + SCORE("A")],
  ["branches that all lanes take, and that no lane takes", F("A"), "for (let i = 0; i < 40; i++) { let v = i * 0.5; if (i < 20) { v += 1; } else { v = v * 2 - 1; } if (i > 100) v = 999; if (i >= 0) v += 0.25; A[i] = v; }" + SCORE("A")],
  ["numbers and NaN as conditions", F("A") + F("B"), "for (let i = 0; i < 40; i++) { A[i] = i % 3 - 1; B[i] = A[i] / A[i]; }\nlet s = 0; for (let i = 0; i < 40; i++) { if (A[i]) s += 1; if (B[i]) s += 100; if (!B[i]) s += 10000; }\nctx.hud.score = s;"],
  // NaN, infinities, reads outside an array
  ["every comparison with NaN, scalar", F("A", 4), "const q = A[9]; let s = 0; if (q < 1) s += 1; if (q <= 1) s += 2; if (q > 1) s += 4; if (q >= 1) s += 8; if (q === 1) s += 16; if (q !== 1) s += 32; if (!(q < 1)) s += 64; s += q > 0 || q <= 0 ? 128 : 256;\nctx.hud.score = s;"],
  ["every comparison with NaN, NEON", F("A") + F("B"), "for (let i = 0; i < 40; i++) A[i] = B[i] / B[i];\nlet s = 0; for (let i = 0; i < 40; i++) { const q = A[i]; if (q < 1) s += 1; if (q <= 1) s += 2; if (q > 1) s += 4; if (q >= 1) s += 8; if (q === 1) s += 16; if (q !== 1) s += 32; if (!(q >= 1)) s += 64; }\nctx.hud.score = s;"],
  ["a NaN test written x !== x", F("A"), "let s = 0; for (let i = 0; i < 40; i++) { const q = (i - 20) / (i % 4); if (q !== q) s += 1; if (q === q) s += 100; A[i] = q; }\nctx.hud.score = s;"],
  ["reads outside a float array are NaN in arithmetic", F("A", 8), "A[0] = 5; A[99] = 7; A[8] = 7;\nctx.hud.score = A[8] + 1;"],
  ["negative and huge indices", F("A", 8), "A[7] = 5; let k = -1; let s = 0; if (A[k] >= 0 || A[k] < 0) s += 1; k = 1000000000; if (A[k] >= 0 || A[k] < 0) s += 2; A[k] = 3; A[-1 - k] = 4; for (let i = 0; i < 8; i++) s += A[i];\nctx.hud.score = s * 10 + A.length;"],
  ["reads outside an integer array are undefined", "const I = new Int32Array(8);", "let k = 8; ctx.hud.score = I[k] + 1;"],
  ["x || fallback for zero, NaN and numbers", F("A", 4), "A[1] = 2.5; A[2] = A[0] / A[0];\nctx.hud.score = (A[0] || 10) + (A[1] || 100) + (A[2] || 1000) + (A[50] || 10000);"],
  ["min and max with NaN, infinities and both zeros", F("A", 4), "const n = A[0] / A[0]; const inf = 1 / A[0]; let s = 0; if (Math.min(n, 1) !== 1) s += 1; if (!(Math.max(1, n) >= 1)) s += 2; if (Math.min(inf, 3) === 3) s += 4; if (Math.max(-inf, 3) === 3) s += 8; if (1 / Math.max(-A[0], A[0]) > 0) s += 16; if (1 / Math.min(A[0], -A[0]) < 0) s += 32;\nctx.hud.score = s;"],
  ["min and max with NaN in lanes", F("A") + F("B"), "for (let i = 0; i < 40; i++) A[i] = i % 5 === 0 ? B[i] / B[i] : i - 20;\nlet s = 0; for (let i = 0; i < 40; i++) { const m = Math.min(Math.max(A[i], -5), 6); if (m >= -5 && m <= 6) s += m; else s += 1000; }\nctx.hud.score = s;"],
  ["infinities flow through arithmetic", F("A"), "let s = 0; for (let i = 0; i < 40; i++) { const x = (i - 20) / (A[i] * 1.5); if (x > 1e30) s += 1; if (x < -1e30) s += 100; if (!(x > 0 || x < 0)) s += 10000; }\nctx.hud.score = s;"],
  // Math functions with exact results
  ["floor, ceil, round, abs and sqrt on both signs", F("A") + F("B"), "for (let i = 0; i < 40; i++) A[i] = (i - 20) * 0.25;\nfor (let i = 0; i < 40; i++) B[i] = Math.floor(A[i]) * 64 + Math.ceil(A[i]) * 8 + Math.round(A[i]) + Math.sqrt(Math.abs(A[i] * A[i])) * 0.5;" + SCORE("B")],
  ["the same functions one value at a time", F("A"), "for (let i = 0; i < 12; i++) { const x = (i - 6) * 0.5; A[i] = Math.floor(x) * 64 + Math.ceil(x) * 8 + Math.round(x) + Math.sign(x) * 0.5; }" + SCORE("A")],
  ["Math.round next to one half", "let a = 0.49999997; let b = 8388609;", "ctx.hud.score = Math.round(a) * 10 + Math.round(-0.5 - a + 0.49999997) + (Math.round(b) === b ? 100 : 0) + Math.round(2.5) * 1000 + Math.round(-2.5) * 10000;"],
  ["the square root of a negative number", F("A"), "let s = 0; for (let i = 0; i < 40; i++) { const r = Math.sqrt(i - 10); if (r >= 0) s += 1; else s += 100; }\nctx.hud.score = s;"],
  ["atan2 picks the right quadrant, signed zeros included", F("A", 8), "const z = A[0] * 1.5; const m = -z; ctx.hud.score = (Math.atan2(z, 1) === 0 ? 1 : 0) + (Math.atan2(z, m) > 3 ? 2 : 0) + (Math.atan2(m, m) < -3 ? 4 : 0) + (Math.atan2(1, z) > 1.5 ? 8 : 0) + (Math.atan2(-1, m) < -1.5 ? 16 : 0) + (Math.atan2(-1, -1) < -2.3 ? 32 : 0) + (Math.atan2(m, 1) === 0 ? 64 : 0);"],
  // Integers
  ["32-bit hashing with shifts and masks", "", "let h = 2166136261 | 0; for (let i = 0; i < 100; i++) { h ^= i * 31; h = (h << 5) - h | 0; h ^= h >>> 7; }\nctx.hud.score = (h >>> 0) % 65521;"],
  ["integer locals leave the int32 range", "", "let a = 2147483647; a += 1; ctx.hud.score = a % 1000 + (a > 0 ? 0.5 : 0);"],
  ["a product past 2^53 is rounded like JavaScript", "", "let s = 123456789; for (let i = 0; i < 6; i++) s = (s * 1103515245 + 12345) % 2147483648;\nctx.hud.score = s % 65521;"],
  ["module integers wrap only where JavaScript wraps", "let g = 2147483600;", "for (let i = 0; i < 20; i++) g += 3; ctx.hud.score = g % 65521;", { frames: 3 }],
  ["remainder by zero", "let z = 0;", "const r = 5 % z; ctx.hud.score = r !== r ? 1 : 2;", { engine: null }],
  ["typed array stores wrap and truncate", "const U = new Uint8Array(4); const H = new Uint16Array(4); const W = new Uint32Array(4); const I = new Int32Array(4);", "U[0] = 300; U[1] = -1.5; U[2] = 1.9; U[3] = 5; U[3] -= 10; H[0] = 65537; H[1] = -2; W[0] = -1; W[1] = 7; W[1] -= 8; I[0] = 4294967295; I[1] = 2147483647; I[1] += 1;\nctx.hud.score = (U[0] + U[1] * 3 + U[2] * 5 + U[3] * 7 + H[0] * 11 + H[1] * 13 + W[0] % 1000 * 17 + W[1] % 997 * 19 + I[0] * 23 + (I[1] === -2147483648 ? 0.5 : 0)) % 65521;"],
  ["NaN and negative floats stored into integer arrays", "const I = new Int32Array(4); const U = new Uint8Array(4); let z = 0.0;", "I[0] = z / z; I[1] = -7.9; I[2] = 3000000000.0; U[0] = z / z; U[1] = -7.9;\nctx.hud.score = I[0] * 1000 + I[1] * 100 + (I[2] === -1294967296 ? 10 : 0) + U[0] + U[1];"],
  ["fill on every array type", "const D = new Float64Array(7); const I = new Int32Array(7); const U = new Uint8Array(7); const M = new Uint8Array(9).fill(300); const N1 = new Float32Array(5).fill(-0.5);", "D.fill(1.25); I.fill(-3.7); U.fill(259); let s = 0.0; for (let i = 0; i < 7; i++) s += D[i] + I[i] * 2 + U[i] * 4; ctx.hud.score = s + M[8] * 100 + N1[4];"],
  ["an integer division used as an index", "const I = new Int32Array(16);" + F("A", 16), "for (let i = 0; i < 16; i++) { I[(i / 2) | 0] += i; A[Math.floor(i / 4)] += 1; A[i >> 1] += 0.5; }\nlet h = 0; for (let i = 0; i < 16; i++) h = (h * 5 + I[i] + A[i]) % 4093;\nctx.hud.score = h;"],
  ["a histogram through a table", "const B = new Uint8Array(64); const H = new Uint16Array(8); const O = new Uint16Array(8);", "for (let i = 0; i < 64; i++) B[i] = (i * i + 3) % 8; H.fill(0); for (let i = 0; i < 64; i++) H[B[i]] += 1;\nlet acc = 0; for (let k = 0; k < 8; k++) { O[k] = acc; acc += H[k]; } let h = 0; for (let k = 0; k < 8; k++) h = h * 7 % 65521 + O[k];\nctx.hud.score = h;", { frames: 2 }],
  ["an i32 game of life", "const G = new Uint8Array(64); const T = new Uint8Array(64);", "if (ctx.tick === 1) { for (let i = 0; i < 64; i++) G[i] = (i * 13 + (i >> 2)) % 3 === 0 ? 1 : 0; }\nfor (let y = 0; y < 8; y++) { for (let x = 0; x < 8; x++) { let n = 0; for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) { if (dx !== 0 || dy !== 0) n += G[((y + dy) & 7) * 8 + ((x + dx) & 7)]; } } T[y * 8 + x] = n === 3 || (n === 2 && G[y * 8 + x] === 1) ? 1 : 0; } }\nlet h = 0; for (let i = 0; i < 64; i++) { G[i] = T[i]; h = (h * 3 + T[i]) % 65521; }\nctx.hud.score = h;", { frames: 5 }],
  // Module state, frames and ctx
  ["module state and hud.score persist between frames", "let n = 0; let x = 0.5; let on = false;" + F("A", 4), "n += 2; x = x * 2; on = !on; A[1] += x; if (on) ctx.hud.score += n; else ctx.hud.score -= 0.5; ctx.hud.score += A[1];", { frames: 7 }],
  ["one-time setup behind a flag", "let ready = false;" + F("A"), "if (!ready) { for (let i = 0; i < 40; i++) A[i] = i * 0.5; ready = true; }\nlet s = 0.0; for (let i = 0; i < 40; i++) { A[i] += 1; s += A[i]; }\nctx.hud.score = s;", { frames: 3 }],
  ["return leaves the frame early", "let n = 0;", "n += 1; if (n % 3 === 2) return; for (let i = 0; i < 20; i++) { if (i === n) { ctx.hud.score += 100; return; } } ctx.hud.score += 1;", { frames: 25 }],
  ["dt, time and tick", "", "ctx.hud.score = ctx.time * 100 + ctx.dt * 10 + ctx.tick;", { frames: 6, dt: 0.25 }],
  ["the ctx parameter can have another name", "", "", { code: "export const systems = [{ run: function (world) { const t = world.transforms; t[3] = world.dt; world.hud.score = t[3] + t.length; } }];", entities: 3, dt: 0.5 }],
  ["two systems share one ctx", "", "", { code: "let k = 1;\nexport const systems = [{ run(ctx) { k *= 2; ctx.hud.score = k; } }, { run(c) { c.hud.score += 0.5; } }];", frames: 3 }],
  ["closures, strings and objects run in the VM", "", "const parts = ['a', 'b'].map((s, i) => s.repeat(i + 1)); const o = { len: parts.join('').length }; ctx.hud.score = o.len + [3, 1, 2].sort()[2];", { engine: "vm" }],
  // Transforms: 12 floats per entity
  ["the initial transforms", "", "const t = ctx.transforms; let s = 0; for (let i = 0; i < 30; i++) { const b = i * 12; s += t[b] * (i + 1) + t[b + 1] * 2 + t[b + 6] + t[b + 7] * 3 + t[b + 8] * 5 + t[b + 3] + t[b + 11]; }\nctx.hud.score = s;", { entities: 30, libm: true }],
  ["a small world computes in doubles", "let e = 0.1;", "const t = ctx.transforms; let s = 0.1; for (let i = 0; i < 9; i++) { const b = i * 12; t[b + 2] = i / 3; s = s * 1.1 + t[b + 2] / 7; }\nctx.hud.score = s + e + ctx.dt;", { entities: 9, frames: 4, dt: 1 / 60 }],
  ["integrate and bounce 150 entities", "", "const t = ctx.transforms; for (let i = 0; i < 150; i++) { const b = i * 12; if (ctx.tick === 1) { t[b] = i % 16; t[b + 1] = i % 5; t[b + 9] = i % 7 - 3; t[b + 10] = 2; } t[b] += t[b + 9] * ctx.dt; t[b + 1] += t[b + 10] * ctx.dt; if (t[b] < 0) { t[b] = 0; t[b + 9] = -t[b + 9]; } else if (t[b] > 15) { t[b] = 15; t[b + 9] = -t[b + 9]; } t[b + 6] = t[b]; t[b + 7] = t[b]; t[b + 8] = t[b]; }\nlet h = 0.5; for (let i = 0; i < t.length; i++) h = (h * 3 + t[i]) % 1021;\nctx.hud.score = h;", { entities: 150, frames: 5, dt: 0.25 }],
  ["more loop iterations than entities", "", "const t = ctx.transforms; let s = 0; for (let i = 0; i < 128; i++) { const b = i * 12; t[b + 2] = i; if (t[b + 2] === i) s += 1; }\nctx.hud.score = s * 1000 + t[t.length - 10];", { entities: 100 }],
  ["entities reached through an index table", "const L = new Uint8Array(120);", "const t = ctx.transforms; for (let i = 0; i < 120; i++) { L[i] = i * 7 % 128; } for (let i = 0; i < 128; i++) { const b = i * 12; t[b + 4] = i; }\nlet s = 0; for (let i = 0; i < 120; i++) { const o = (3 + L[i]) * 12; if (t[o + 4] >= 0) s += t[o + 4]; else s += 5000; }\nctx.hud.score = s;", { entities: 128 }],
  ["two entity ranges in one loop", "", "const t = ctx.transforms; for (let i = 0; i < 60; i++) { const a = i * 12; const b = (60 + i) * 12; t[a + 2] = i; t[b + 2] = t[a + 2] * 2; }\nfor (let i = 0; i < 60; i++) { const a = i * 12; const b = (60 + i) * 12; t[a] = t[b + 2] - t[a + 2]; }\nlet s = 0; for (let i = 0; i < 120; i++) { const b = i * 12; s += t[b + 2] + (i < 60 ? t[b] : 0); }\nctx.hud.score = s;", { entities: 120 }],
  // Math functions, whose results are rarely round numbers
  ["sin, cos, exp, log, atan2 and hypot in lanes", F("A"), "let s = 0; for (let i = 0; i < 40; i++) { const x = i * 0.21 - 4; s += Math.sin(x) + Math.cos(x) * 2 + Math.exp(-x * 0.3) + Math.log(x + 5) + Math.atan2(x, 1.5 - x) + Math.hypot(x, 2); }\nctx.hud.score = s;", { libm: true }],
  ["the same functions outside a loop", "let x = -2.75;", "x += 0.5; ctx.hud.score += Math.sin(x) + Math.cos(x) * 2 + Math.exp(-x * 0.3) + Math.log(x + 5) + Math.atan2(x, 1.5 - x) + Math.hypot(x, 2);", { frames: 10, libm: true }],
  ["several divisions by a local that changes and is shadowed", "", "let s = 0; for (let i = 0; i < 40; i++) { let d = i + 1; s += 1 / d + 7 / d; if (i % 3 === 0) { s += 2 / d; d += 2; } else { d = d * 0.5; } s += 3 / d; { const d = i + 9; s += 5 / d; } s -= 0.25 / d; }\nctx.hud.score = s;", { libm: true }],
  ["matrix product", F("A", 256) + F("B", 256) + F("C", 256), "for (let i = 0; i < 256; i++) { A[i] = i % 7 - 3; B[i] = i % 5 - 2; } for (let i = 0; i < 16; i++) { const r = i * 16; for (let k = 0; k < 16; k++) { const a = A[r + k]; const q = k * 16; for (let j = 0; j < 16; j++) C[r + j] += a * B[q + j]; } }\nlet h = 0.5; for (let i = 0; i < 256; i++) h = (h * 3 + C[i]) % 1021;\nctx.hud.score = h;", { frames: 2 }],
  ["springs under gravity", F("P") + F("V"), "for (let i = 0; i < 40; i++) { if (ctx.tick === 1) P[i] = i * 0.1; const f = (2 - P[i]) * 12 - V[i] * 0.8 - 9.81; V[i] += f * ctx.dt; P[i] += V[i] * ctx.dt; if (P[i] < 0) { P[i] = -P[i] * 0.5; V[i] = Math.abs(V[i]) * 0.5; } }\nlet s = 0; for (let i = 0; i < 40; i++) s += P[i] * (i + 1);\nctx.hud.score = s;", { frames: 40, dt: 1 / 60, libm: true }],
];

for (const [name, top, body, { code, libm = false, engine = "jit", ...opts } = {}] of KERNEL_CASES) {
  await test(`kernel: ${name}`, () => checkKernel(code ?? kernel(body, top), opts, libm, engine));
}

// ---------------------------------------------------------------------------------------------------------
// Random programs from fixed seeds
// ---------------------------------------------------------------------------------------------------------

function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  return { chance: (p) => next() < p, int, pick: (a) => a[int(a.length)] };
}

/** An integer function with loops, conditions and two typed arrays. */
function randomFn(seed) {
  const r = rng(seed);
  let id = 0;
  const lit = () => (r.chance(0.8) ? r.int(20) : r.pick([255, 256, 4095, 4096, 65535, 1000003, 2147483647, 2147483648, 4294967295, 2 ** 52]));
  const expr = (vars, d) => {
    if (d === 0 || r.chance(0.2)) return r.chance(0.7) ? r.pick(vars) : `${lit()}`;
    const [a, b] = [expr(vars, d - 1), expr(vars, d - 1)];
    return r.pick([
      () => `(${a} ${r.pick(["+", "-", "*"])} ${b})`,
      () => `(${a} ${r.pick(["+", "-", "*"])} ${b})`,
      () => `(${a} ${r.pick(["&", "|", "^", "<<", ">>", ">>>"])} ${b})`,
      () => `(${a} % ${r.pick([3, 7, 10, 256, b])})`,
      () => `((${a} / ${b}) | 0)`,
      () => `(${r.pick(["-", "~"])}(${a}))`,
      () => `(${cond(vars, d - 1)} ? ${a} : ${b})`,
      () => `${r.pick(["u8", "i32"])}[(${a}) & 15]`,
    ])();
  };
  const cmp = (vars, d) => `${expr(vars, d)} ${r.pick(["<", "<=", ">", ">=", "===", "!=="])} ${expr(vars, d)}`;
  const cond = (vars, d) => (r.chance(0.6) ? `(${cmp(vars, d)})` : r.chance(0.5) ? `(${cmp(vars, d)} ${r.pick(["&&", "||"])} !(${cmp(vars, d)}))` : `(${expr(vars, d)})`);
  const stmt = (vars, muts, d, loop) => {
    const k = r.int(d > 0 ? 9 : 6);
    if (k < 1) {
      const v = `v${id++}`;
      const s = `let ${v} = ${expr(vars, 2)};`;
      vars.push(v);
      muts.push(v);
      return s;
    }
    if (k < 4) return `${r.pick(muts)} ${r.pick(["=", "+=", "-=", "*=", "^=", "|=", "&=", "%=", ">>>="])} ${expr(vars, 2)};`;
    if (k < 5) return `${r.pick(["u8", "i32"])}[(${expr(vars, 1)}) & 15] = ${expr(vars, 2)};`;
    if (k < 6) return loop ? `if (${cond(vars, 1)}) ${r.pick(["break", "continue"])};` : `${r.pick(muts)}++;`;
    const inner = (extra = []) => {
      const [vs, ms] = [[...vars, ...extra], [...muts]];
      return Array.from({ length: 1 + r.int(3) }, () => stmt(vs, ms, d - 1, loop || extra.length > 0)).join(" ");
    };
    if (k < 7) return `if (${cond(vars, 1)}) { ${inner()} } else { ${inner()} }`;
    if (k < 8) {
      const i = `i${id++}`;
      return `for (let ${i} = ${r.int(3)}; ${i} < ${2 + r.int(9)}; ${i}${r.pick(["++", " += 2"])}) { ${inner([i])} }`;
    }
    const i = `i${id++}`;
    if (r.chance(0.5)) return `for (let ${i} = ${r.pick([0, 1, 5, -2])}; ${i} ${r.pick(["<", "<="])} ${r.pick([15, 64, 99, 100])}; ${i} += ${r.pick([1, 2, 3, 7])}) u8[${i}] = ${r.pick([0, 1, 300])};`;
    return `for (let ${i} = ${r.int(3)}; ${i} ${r.pick(["<", "<="])} ${r.pick([15, 64, 99, 100])}; ${i}++) s += u8[${i}];`;
  };
  const vars = ["n", "s"];
  const muts = ["n", "s"];
  const body = Array.from({ length: 3 + r.int(6) }, () => stmt(vars, muts, 2, false)).join("\n  ");
  return {
    src: `function f(n) {\n  let s = ${lit()};\n  const u8 = new Uint8Array(100);\n  const i32 = new Int32Array(16);\n  u8.fill(${lit()});\n  ${body}\n  return ${expr(vars, 2)} + s;\n}`,
    arg: r.chance(0.8) ? r.int(200) - 50 : r.pick([2147483648, -4294967296, 2 ** 53, 0]),
  };
}

/** A kernel of loops over three arrays. */
function randomKernel(seed) {
  const r = rng(seed);
  let id = 0;
  const arrays = ["A", "B", "C"];
  const at = (i, base) => r.pick([`[${i}]`, `[${i}]`, `[${base} + ${i}]`, `[${base} + ${i} - ${r.int(3)}]`, `[${r.int(42)}]`]);
  const expr = (c, d) => {
    if (d === 0 || r.chance(0.25)) return r.chance(0.5) ? r.pick(c.vars) : r.chance(0.6) ? r.pick(arrays) + at(c.i, "base") : r.pick(["0.5", "2", "-1", "0.25", "3", "0"]);
    const [a, b] = [expr(c, d - 1), expr(c, d - 1)];
    return r.pick([
      () => `(${a} ${r.pick(["+", "-", "*"])} ${b})`,
      () => `(${a} ${r.pick(["+", "-"])} ${b})`,
      () => `(${a} / ${r.pick(["2", "4", "0.5"])})`,
      () => `Math.${r.pick(["min", "max"])}(${a}, ${b})`,
      () => `(Math.${r.pick(["floor", "ceil", "abs", "round"])}(${a}))`,
      () => `(${cond(c, d - 1)} ? ${a} : ${b})`,
    ])();
  };
  const cmp = (c, d) => `${expr(c, d)} ${r.pick(["<", "<=", ">", ">="])} ${expr(c, d)}`;
  const cond = (c, d) => (r.chance(0.6) ? `(${cmp(c, d)})` : `(${cmp(c, d)} ${r.pick(["&&", "||"])} !(${cmp(c, d)}))`);
  const stmt = (c, d) => {
    const k = r.int(d > 0 ? 8 : 6);
    if (k < 2) {
      const v = `v${id++}`;
      const s = `let ${v} = ${expr(c, 2)};`;
      c.vars.push(v);
      c.muts.push(v);
      return s;
    }
    if (k < 3 && c.muts.length) return `${r.pick(c.muts)} = ${expr(c, 2)};`;
    if (k < 5) return `${r.pick(arrays)}${at(c.i, "base")} = ${expr(c, 2)};`;
    if (k < 6) return r.chance(0.5) ? `s += (${expr(c, 1)});` : "count += 1;";
    const block = () => {
      const inner = { ...c, vars: [...c.vars], muts: [...c.muts] };
      return Array.from({ length: 1 + r.int(3) }, () => stmt(inner, d - 1)).join(" ");
    };
    return `if (${cond(c, 1)}) { ${block()} }${r.chance(0.5) ? ` else { ${block()} }` : ""}`;
  };
  const loops = Array.from({ length: 1 + r.int(2) }, () => {
    const i = `i${id++}`;
    const c = { i, vars: [i, "k"], muts: [] };
    return `for (let ${i} = ${r.pick([0, 0, 1, 2])}; ${i} < ${r.pick([16, 19, 24, 33, 40])}; ${i}++) {\n  ${Array.from({ length: 2 + r.int(5) }, () => stmt(c, 2)).join("\n  ")}\n}`;
  }).join("\n");
  const body = `if (ctx.tick === 1) { for (let i = 0; i < 40; i++) { A[i] = i % 9 * 0.5 - 2; B[i] = i * 5 % 13 * 0.25; C[i] = 3 - i % 4; } }
let base = ${r.pick([0, 1, 4, 20])}; const k = ${r.pick([0.5, 1.5, 3])}; let s = 0.5; let count = 0;
${loops}
let h = 1.0;
for (let i = 0; i < 40; i++) { h = (h * 3 + (A[i] >= -99999 ? A[i] : 77)) % 1021; h = (h * 3 + (B[i] >= -99999 ? B[i] : 77)) % 1021; h = (h * 3 + (C[i] >= -99999 ? C[i] : 77)) % 1021; }
ctx.hud.score = h * 2 + (s >= -99999 ? s % 64 : 77) + count % 32;`;
  return kernel(body, arrays.map((a) => F(a)).join(""));
}

const FN_SEEDS = onBun ? 1500 : 120;
await test(`random: ${FN_SEEDS} integer functions`, async () => {
  let compiled = 0;
  for (let seed = 1; seed <= FN_SEEDS; seed++) {
    const { src, arg } = randomFn(seed);
    const want = refFn(src, "f", arg);
    const got = await compileAndRunFn(src, "f", arg);
    assert.ok(got.ok && Object.is(got.value, want.value), `seed ${seed}: f(${arg}) should be ${show(want.value ?? want.threw)}, got ${show(got.value ?? got.error)} (usedJit ${got.usedJit})\n${src}`);
    if (got.usedJit) compiled++;
  }
  assert.ok(compiled > FN_SEEDS * 0.25, `only ${compiled} of ${FN_SEEDS} were compiled`);
});

const KERNEL_SEEDS = onBun ? 2000 : 200;
await test(`random: ${KERNEL_SEEDS} kernels`, async () => {
  let compiled = 0;
  for (let seed = 1; seed <= KERNEL_SEEDS; seed++) {
    const src = randomKernel(seed);
    const opts = { frames: 1 + (seed % 2) };
    const want = refKernel(src, opts);
    const got = await runKernel(src, opts);
    assert.ok(got.ok && Object.is(got.score, want), `seed ${seed}: expected ${show(want)}, got ${show(got.score ?? got.error)} (usedJit ${got.usedJit})\n${src}`);
    if (got.usedJit) compiled++;
  }
  assert.ok(compiled > KERNEL_SEEDS * 0.9, `only ${compiled} of ${KERNEL_SEEDS} were compiled`);
});

// ---------------------------------------------------------------------------------------------------------
// Kernels the compiler must get right or leave to the VM: names, module shape, and values at the edges
// ---------------------------------------------------------------------------------------------------------

const K = (name, top, body, opts = {}, libm = true, engine = null) => [`kernel: ${name}`, () => checkKernel(kernel(body, top), opts, libm, engine)];
const throwsInKernel = (name, top, body) => [
  `kernel: ${name}`,
  async () => {
    assert.throws(() => refKernel(kernel(body, top)));
    const r = await runKernel(kernel(body, top));
    assert.equal(r.ok, false, `JavaScript throws, got score ${r.score}`);
  },
];
const LOOP32 = (body) => `let s = 0; for (let i = 0; i < 32; i++) { ${body} } ctx.hud.score = s;`;

const LET = (body) => `let s = 0.5;\n${body}\nctx.hud.score = s;`;
const system = (src) => `let n = 1;\nexport const systems = [${src}];`;

const STRICT_CASES = [
  // Names and scopes
  K("a local const that shadows a module const as a loop bound", "const N = 64;", "let s = 0; const N = 20; for (let i = 0; i < N; i++) s += 1; ctx.hud.score = s;", {}, false),
  K("a loop variable with the name of a module const", "const i = 100;", "let s = 0; for (let i = 0; i < 4; i++) { const q = i * 2; s += q; } ctx.hud.score = s;", {}, false),
  K("var declared again in an inner block", "", "var x = 1; if (ctx.tick > 0) { var x = 7; } ctx.hud.score = x;", {}, false),
  K("var as the loop variable, read after the loop", "", "var i = 5; for (var i = 0; i < 32; i++) {} ctx.hud.score = i;", {}, false),
  K("var without a value keeps the previous iteration's", "", "let s = 0; for (let i = 0; i < 9; i++) { var x; if (i % 3 === 0) x = i * 0.5; s += x; } ctx.hud.score = s;", {}, false),
  K("var declared again without a value", "", "var x = 1; var x; ctx.hud.score = x;", {}, false),
  throwsInKernel("assigning a const that is not a constant expression", F("A", 4), "const q = A[0]; q = 5; ctx.hud.score = q;"),
  throwsInKernel("assigning a const in a NEON loop", "", LOOP32("const q = i; q += 1; s += q;")),
  throwsInKernel("a let declared twice", "", "let a = 1; let a = 2; ctx.hud.score = a;"),
  ["kernel: an assignment in an arrow function without braces", () => checkKernel("export const systems = [{ run: (ctx) => (ctx.hud.score = 5) }];", {}, false, null)],
  K("an assignment in a return statement", "", "return (ctx.hud.score = 5);", {}, false),
  ["kernel: a system property with a side effect", () => checkKernel("let n = 1;\nexport const systems = [{ id: (n = 5), run(ctx) { ctx.hud.score = n; } }];", {}, false, null)],
  ["kernel: a second `run` from a spread", () => checkKernel("export const systems = [{ run(ctx) { ctx.hud.score = 1; }, ...{ run(ctx) { ctx.hud.score = 9; } } }];", {}, false, null)],
  throwsInKernel("a local read before its declaration", "", "ctx.hud.score = a; const a = 1;"),
  throwsInKernel("a hidden module variable read before the local's declaration", "let a = 5;", "const b = a; const a = 1; ctx.hud.score = b;"),
  throwsInKernel("an undeclared name", "", "ctx.hud.score = 1; if (ctx.tick > 0) missing = 2;"),
  K("sibling blocks reuse a name for a float and a large integer", "let g = -8;", LET("{ const a = 0.5; s += a; } { const a = g >>> 1; s += a & 1023; }"), {}, false, "jit"),
  K("an inner float hides an outer integer", "", LET("const a = 2147483647 | 0; for (let i = 0; i < 3; i++) { const a = i * 0.5; s += a; } s += a & 1023;"), {}, false, "jit"),
  K("three levels of the same name", "", LET("let a = 1; { a += 1; let b = a; { let a = b * 2.5; a += 1; s += a; } s += a; } s += a * 10;"), {}, false, "jit"),
  ["kernel: `run` without parameters", () => checkKernel("let n = 0;\nexport const systems = [{ run() { n += 1; } }];", { frames: 3 }, false, null)],
  ["kernel: a getter for `run`", () => checkKernel(system("{ get run() { return (ctx) => { ctx.hud.score = n + 4; }; } }"), {}, false, "vm")],
  // Integers, floats and booleans
  K("a stale cos after x[i] += a * b", F("A"), `for (let i = 0; i < 40; i++) A[i] = i * 0.1;\n${LOOP32("const p = Math.sin(A[i]); A[i] += p * 2; s += p * 10 + Math.cos(A[i]);")}`),
  K("a stale cos after x[i] -= a * b on another index", F("A", 48), `for (let i = 0; i < 48; i++) A[i] = i * 0.1; const base = ctx.tick * 4;\n${LOOP32("const p = Math.sin(A[base + i]); A[base + i] -= p * 2; s += p * 10 + Math.cos(A[base + i]);")}`),
  K("a stale cos between two adjacent transform stores", "", "const t = ctx.transforms; for (let i = 0; i < 200; i++) { const b = i * 12; t[b] = Math.sin(t[b]); t[b + 1] = Math.cos(t[b]); } let s = 0; for (let i = 0; i < 200; i++) { const b = i * 12; s += t[b + 1]; } ctx.hud.score = s;", { entities: 200 }),
  K("a stale cos after three equal transform stores", "", "const t = ctx.transforms; let s = 0; for (let i = 0; i < 200; i++) { const b = i * 12; const v = i * 0.01; const q = Math.sin(t[b]); t[b] = v; t[b + 1] = v; t[b + 2] = v; s += q + Math.cos(t[b]); } ctx.hud.score = s;", { entities: 200 }),
  K("2^31 stored in a module variable", "let g = 0;", "g = 2147483648; ctx.hud.score = g;", {}, false),
  K("a large sum stored in a module variable", "let g = 0;", "let s = 0; for (let k = 0; k < 200; k++) { for (let i = 0; i < 4096; i++) s += 4096; } g = s; ctx.hud.score = g;", {}, false),
  K("exp of a large number is Infinity", "let a = 100.5;", "ctx.hud.score = Math.exp(a * 10);", {}, false),
  K("exp of a very negative number is 0", "let a = -100.5;", "ctx.hud.score = Math.exp(a * 10) === 0 ? 1 : 2;", {}, false),
  K("log of Infinity is Infinity", "let z = 0.0;", "ctx.hud.score = Math.log(1 / z);", {}, false),
  K("atan2(Infinity, Infinity) is PI / 4", "let z = 0.0;", "ctx.hud.score = Math.atan2(1 / z, 1 / z);", {}, true),
  K("hypot of large values that fit a float", "let a = 1e20;", "ctx.hud.score = Math.hypot(a, a) / 1e20;", {}, true),
  K("hypot(Infinity, NaN) is Infinity", "let z = 0.0;", "ctx.hud.score = Math.hypot(1 / z, z / z);", {}, false),
  K("Math.round(-0.25) is -0", "let a = -0.25;", "ctx.hud.score = 1 / Math.round(a);", {}, false),
  K("ToInt32 below -2^63 in a small world", "let x = 0.5;", "const t = ctx.transforms; for (let i = 0; i < 2; i++) { const b = i * 12; t[b] = 1; } x = -123456789012345678901.5; ctx.hud.score = x | 0;", {}, false),
  K("a boolean or a number, by condition", "", "const a = ctx.tick > 0 ? ctx.tick > 5 : 3; ctx.hud.score = a === false ? 1 : 2;", {}, false),
  K("a boolean in arithmetic", "", "const a = ctx.tick > 0; ctx.hud.score = -a + a * 4 + (a + 1);", {}, false),
  K("floor and ceil of an integer quotient", "let a = 2000000001;", "ctx.hud.score = Math.floor(a / 2) - 1000000000 + (Math.ceil(a / 2) - 1000000000) * 10;", {}, false),
  K("a comparison of large integers", "let a = 16777217; let b = 16777216;", "ctx.hud.score = (a > b ? 1 : 0) + (a === b ? 4 : 0);", {}, false),
  K("a score that counts past 2^24", "", "ctx.hud.score += 16777217; ctx.hud.score += 1;", { frames: 3 }, false),
  K("integers past 2^24 in a NEON loop", "", LOOP32("const v = i * 1000000; s += v % 7;"), {}, false),
  K("an outer integer past 2^24 in a NEON loop", F("A", 32), "let k = 16777216; for (let j = 0; j < 5; j++) k += 1; for (let i = 0; i < 32; i++) A[i] = (k + i) % 10; let s = 0; for (let i = 0; i < 32; i++) s = s * 0.5 + A[i]; ctx.hud.score = s;", {}, true),
  K("a NEON sum that passes 2^31", "", "let s = 0; for (let i = 0; i < 4096; i++) s += 1000000; ctx.hud.score = s;", {}, false),
  K("a NEON division is rounded once", F("A", 32), "let bad = 0; for (let i = 0; i < 32; i++) A[i] = (i + 1) / (i + 1); for (let i = 0; i < 32; i++) if (A[i] !== 1) bad += 1; ctx.hud.score = bad;", {}, false),
  K("Math.round keeps -0 in lanes", F("A", 32), "for (let i = 0; i < 32; i++) A[i] = Math.round(i * -0.01); let s = 0; for (let i = 0; i < 32; i++) if (1 / A[i] < 0) s += 1; ctx.hud.score = s;", {}, false),
  K("hypot of tiny and of huge values in lanes", F("A", 32), "for (let i = 0; i < 32; i++) A[i] = Math.hypot(1e-30 * i, 1e-30) * 1e30 + Math.hypot(1e25 * i, 1e25) / 1e25; let s = 0; for (let i = 0; i < 32; i++) s += A[i]; ctx.hud.score = s;", {}, true),
  K("exp far outside its range, in lanes", F("A", 32), "for (let i = 0; i < 32; i++) A[i] = i < 16 ? -800 - i : 800 + i; let s = 0; for (let i = 0; i < 32; i++) { const e = Math.exp(A[i]); if (e === 0) s += 1; if (e === 1 / 0) s += 100; } ctx.hud.score = s;", {}, false),
  K("a product minus an equal product is 0", "let a = 1.1; let b = 0.7;", "ctx.hud.score = a * b - b * a;", {}, false),
  K("a loop that a float controls ends", "", "let t = 1; let n = 0; while (t < 1.0001) { t += 2e-8; n++; } ctx.hud.score = n;", {}, false),
];

for (const [name, fn] of STRICT_CASES) await test(name, fn);

await test("fn: identifiers with letters outside ASCII", () => checkFn("function f(n) { const año = n + 1; return año; }", "f", [1]));

console.log(`\n${runtimeName}: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);

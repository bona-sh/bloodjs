import assert from "node:assert/strict";
import { evalSync, Sandbox, Runtime, createRuntime } from "./dist/index.js";
import { MISSING_BUILT_INS } from "../../conformance/builtins.mjs";

const runtimeName = typeof Bun !== "undefined" ? `Bun ${Bun.version}` : `Node ${process.version}`;
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(err);
  }
}

console.log(`Running bloodjs package tests on ${runtimeName}...`);

// 1. Preserve undefined vs null across JS/Wasm boundary
await test("undefined vs null in evalSync", async () => {
  const rUndef = await evalSync("undefined");
  assert.equal(rUndef.ok, true);
  assert.equal(rUndef.value, undefined);
  assert.equal("value" in rUndef, true);

  const rVoid = await evalSync("let x = 1;");
  assert.equal(rVoid.ok, true);
  assert.equal(rVoid.value, undefined);

  const rNull = await evalSync("null");
  assert.equal(rNull.ok, true);
  assert.equal(rNull.value, null);
  assert.notEqual(rNull.value, undefined);

  const rGlobals = await evalSync("[a === undefined, b === null, c === 42]", {
    globals: { a: undefined, b: null, c: 42 },
  });
  assert.equal(rGlobals.ok, true);
  assert.deepEqual(rGlobals.value, [true, true, true]);
});

await test("undefined vs null in Runtime.execute (script return, host return, host args)", async () => {
  const seenArgs = [];
  const rt = Runtime.make({
    globals: {
      api: {
        retUndef: async () => undefined,
        retNull: async () => null,
        echoArgs: async (a, b, c) => {
          seenArgs.push([a, b, c]);
          return { aUndef: a === undefined, bNull: b === null, c };
        },
      },
    },
  });

  const r1 = await rt.execute("return undefined;");
  assert.equal(r1.ok, true);
  assert.equal(r1.value, undefined);

  const r2 = await rt.execute("return null;");
  assert.equal(r2.ok, true);
  assert.equal(r2.value, null);

  const r3 = await rt.execute("const x = 1;");
  assert.equal(r3.ok, true);
  assert.equal(r3.value, undefined);

  const r4 = await rt.execute(`
    const [u, n, echoed] = await Promise.all([
      api.retUndef(),
      api.retNull(),
      api.echoArgs(undefined, null, "ok"),
    ]);
    return {
      uIsUndef: u === undefined,
      uIsNull: u === null,
      nIsUndef: n === undefined,
      nIsNull: n === null,
      echoed,
    };
  `);
  assert.equal(r4.ok, true);
  assert.deepEqual(r4.value, {
    uIsUndef: true,
    uIsNull: false,
    nIsUndef: false,
    nIsNull: true,
    echoed: { aUndef: true, bNull: true, c: "ok" },
  });
  assert.equal(seenArgs.length, 1);
  assert.equal(seenArgs[0][0], undefined);
  assert.equal(seenArgs[0][1], null);
  assert.equal(seenArgs[0][2], "ok");
});

await test("undefined vs null in low-level Sandbox.step", async () => {
  const sb = await Sandbox.start(
    `const a = await getA(); const b = await getB(); return [a === undefined, b === null];`,
    { asyncFns: [["getA", 1], ["getB", 2]] }
  );
  assert.equal(sb.status, "pending");
  assert.equal(sb.pendingCalls.length, 1);
  const sb2 = sb.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: true, value: undefined }]);
  assert.equal(sb2.status, "pending");
  assert.equal(sb2.pendingCalls.length, 1);
  const sb3 = sb2.step([{ promiseId: sb2.pendingCalls[0].promiseId, ok: true, value: null }]);
  assert.equal(sb3.ok, true);
  assert.deepEqual(sb3.value, [true, true]);
});

// 2. syncFns + structured log levels + uncatchable exit(val)
await test("syncFns (flat globals + namespaced) and chronological execution across awaits", async () => {
  const events = [];
  const kv = new Map();
  const rt = createRuntime({
    globals: {
      tools: {
        fetchItem: async (id) => {
          events.push(`async:fetch:${id}`);
          return `item_${id}`;
        },
      },
    },
    syncFns: {
      text: (s) => events.push(`text:${s}`),
      image: (url) => events.push(`image:${url}`),
      store: (k, v) => {
        kv.set(k, v);
        events.push(`store:${k}=${v}`);
      },
      load: (k) => kv.get(k),
      ui: {
        badge: (label) => events.push(`ui.badge:${label}`),
      },
    },
  });

  const res = await rt.execute(`
    text("start");
    store("count", 10);
    ui.badge("beta");
    const item = await tools.fetchItem("42");
    const loaded = await load("count");
    image("https://example.com/" + item + ".png");
    text("done:" + loaded);
    return { item, loaded };
  `);

  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { item: "item_42", loaded: 10 });
  assert.deepEqual(events, [
    "text:start",
    "store:count=10",
    "ui.badge:beta",
    "async:fetch:42",
    "image:https://example.com/item_42.png",
    "text:done:10",
  ]);
});

await test("structured console.{log, info, warn, error, debug} with backward-compat logs", async () => {
  const rt = Runtime.make({
    globals: {
      step: async () => "ok",
    },
  });
  const res = await rt.execute(`
    console.log("a", 1);
    console.info("b");
    console.warn("c");
    await step();
    console.error("d");
    console.debug("e");
    return 1;
  `);
  assert.equal(res.ok, true);
  assert.deepEqual(res.logs, ["a 1", "b", "c", "d", "e"]);
  assert.deepEqual(res.logEntries, [
    { level: "log", text: "a 1" },
    { level: "info", text: "b" },
    { level: "warn", text: "c" },
    { level: "error", text: "d" },
    { level: "debug", text: "e" },
  ]);

  const sres = await evalSync(`console.warn("w"); console.debug("d"); 7;`);
  assert.equal(sres.ok, true);
  assert.equal(sres.value, 7);
  assert.deepEqual(sres.logs, ["w", "d"]);
  assert.deepEqual(sres.logEntries, [
    { level: "warn", text: "w" },
    { level: "debug", text: "d" },
  ]);
});

await test("uncatchable exit(val) in evalSync and Runtime.execute (including syncFns.exit)", async () => {
  const r1 = await evalSync(
    `
    try {
      exit({ answer: 42 });
    } catch (e) {
      return "caught";
    }
    "after";
  `,
    { exit: true }
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.exited, true);
  assert.deepEqual(r1.value, { answer: 42 });

  const rUndef = await evalSync(`exit();`, { exit: true });
  assert.equal(rUndef.ok, true);
  assert.equal(rUndef.exited, true);
  assert.equal(rUndef.value, undefined);

  const exitHookCalls = [];
  const texts = [];
  const rt = Runtime.make({
    globals: {
      work: async () => "step1",
    },
    syncFns: {
      text: (s) => texts.push(s),
      exit: (val) => exitHookCalls.push(val),
    },
  });

  const r2 = await rt.execute(`
    const w = await work();
    text("before-exit:" + w);
    try {
      exit({ status: "early", w });
    } catch (e) {
      return "must-not-catch";
    }
    return "unreachable";
  `);
  assert.equal(r2.ok, true);
  assert.equal(r2.exited, true);
  assert.deepEqual(r2.value, { status: "early", w: "step1" });
  assert.deepEqual(texts, ["before-exit:step1"]);
  assert.deepEqual(exitHookCalls, [{ status: "early", w: "step1" }]);
});

// 3. determinism: { nowMs, seed }
await test("determinism { nowMs, seed } across evalSync, Runtime.execute, and snapshots", async () => {
  const code = `
    const r1 = Math.random();
    const r2 = Math.random();
    const now = Date.now();
    const d = new Date();
    return { r1, r2, now, iso: d.toISOString(), isDate: d instanceof Date };
  `;
  const rtA = Runtime.make({ determinism: { nowMs: 1_700_000_000_000, seed: 12345 } });
  const rtB = Runtime.make({ determinism: { nowMs: 1_700_000_000_000, seed: 12345 } });
  const rtC = Runtime.make({ determinism: { nowMs: 1_700_000_000_000, seed: 99999 } });

  const a = await rtA.execute(code);
  const b = await rtB.execute(code);
  const c = await rtC.execute(code);

  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(c.ok, true);
  assert.deepEqual(a.value, b.value);
  assert.equal(a.value.now, 1_700_000_000_000);
  assert.equal(a.value.iso, "2023-11-14T22:13:20.000Z");
  assert.equal(a.value.isDate, true);
  assert.notEqual(a.value.r1, c.value.r1);

  const ev1 = await evalSync("[Date.now(), Math.random()]", {
    determinism: { nowMs: 1_600_000_000_000, seed: 7 },
  });
  const ev2 = await evalSync("[Date.now(), Math.random()]", {
    determinism: { nowMs: 1_600_000_000_000, seed: 7 },
  });
  assert.equal(ev1.ok, true);
  assert.deepEqual(ev1.value, ev2.value);
  assert.equal(ev1.value[0], 1_600_000_000_000);
});

// 4. Structured error classification + stalled detection + host error { name, message }
await test("structured error classification (syntax, memory, step_limit, runtime, stalled)", async () => {
  const syn = await evalSync("const x = ;");
  assert.equal(syn.ok, false);
  assert.equal(syn.errorKind, "syntax");
  assert.equal(syn.errorName, "SyntaxError");
  assert.equal(typeof syn.error, "string");
  assert.equal(typeof syn.errorMessage, "string");

  const mem = await evalSync("new Float32Array(50_000_000);", { maxMemoryBytes: 256 * 1024 });
  assert.equal(mem.ok, false);
  assert.equal(mem.errorKind, "memory");

  const step = await evalSync("let i = 0; while (true) { i++; }", { maxSteps: 5000 });
  assert.equal(step.ok, false);
  assert.equal(step.errorKind, "step_limit");

  const typeErr = await evalSync("const x = null; x.foo;");
  assert.equal(typeErr.ok, false);
  assert.equal(typeErr.errorKind, "runtime");
  assert.equal(typeErr.errorName, "TypeError");

  const rangeErr = await evalSync(`throw new RangeError("out of bounds");`);
  assert.equal(rangeErr.ok, false);
  assert.equal(rangeErr.errorKind, "runtime");
  assert.equal(rangeErr.errorName, "RangeError");
  assert.equal(rangeErr.errorMessage, "out of bounds");

  const rt = Runtime.make();
  const stalled = await rt.execute("await new Promise(() => {}); return 1;");
  assert.equal(stalled.ok, false);
  assert.equal(stalled.errorKind, "stalled");
  assert.equal(stalled.errorName, "StalledError");
  assert.match(stalled.errorMessage, /stalled/i);

  // Stalled after a resolved host call
  const rt2 = Runtime.make({ globals: { ping: async () => "ok" } });
  const stalled2 = await rt2.execute("await ping(); await new Promise(() => {}); return 2;");
  assert.equal(stalled2.ok, false);
  assert.equal(stalled2.errorKind, "stalled");
  assert.equal(stalled2.errorName, "StalledError");
});

await test("host call rejection preserves { name, message } inside JS and back to host", async () => {
  class QuotaError extends Error {
    constructor(msg) {
      super(msg);
      this.name = "QuotaError";
    }
  }
  const rt = Runtime.make({
    globals: {
      tools: {
        badType: async () => {
          throw new TypeError("expected string");
        },
        overQuota: async () => {
          throw new QuotaError("daily cap reached");
        },
      },
    },
  });

  const caught = await rt.execute(`
    let a, b;
    try { await tools.badType(); } catch (e) { a = { name: e.name, msg: e.message, isType: e instanceof TypeError }; }
    try { await tools.overQuota(); } catch (e) { b = { name: e.name, msg: e.message }; }
    return { a, b };
  `);
  assert.equal(caught.ok, true);
  assert.deepEqual(caught.value, {
    a: { name: "TypeError", msg: "expected string", isType: true },
    b: { name: "QuotaError", msg: "daily cap reached" },
  });

  const uncaught = await rt.execute(`await tools.overQuota();`);
  assert.equal(uncaught.ok, false);
  assert.equal(uncaught.errorKind, "runtime");
  assert.equal(uncaught.errorName, "QuotaError");
  assert.equal(uncaught.errorMessage, "daily cap reached");
});

// 5. Wall-clock timeoutMs & AbortSignal + non-blocking Worker runner
await test("timeoutMs kills while(true){} in evalSync without blocking event loop", async () => {
  let ticks = 0;
  const interval = setInterval(() => {
    ticks++;
  }, 10);
  const t0 = Date.now();
  try {
    const res = await evalSync("let i = 0; while (true) { i++; }", {
      maxSteps: 1_000_000_000,
      timeoutMs: 60,
    });
    const elapsed = Date.now() - t0;
    assert.equal(res.ok, false);
    assert.equal(res.errorKind, "timeout");
    assert.equal(res.errorName, "TimeoutError");
    assert.ok(elapsed < 10_000, `expected fast timeout termination, got ${elapsed}ms`);
    assert.ok(ticks >= 1, `expected main event loop to stay responsive (ticks=${ticks})`);
  } finally {
    clearInterval(interval);
  }
});

await test("timeoutMs kills while(true){} after await in Runtime.execute (Worker mode)", async () => {
  const rt = Runtime.make({
    maxSteps: 1_000_000_000,
    globals: {
      go: async () => "ready",
    },
  });
  const t0 = Date.now();
  const res = await rt.execute(
    `
    console.info("before-spin");
    const x = await go();
    while (true) {}
    return x;
  `,
    { timeoutMs: 400 }
  );
  const elapsed = Date.now() - t0;
  assert.equal(res.ok, false);
  assert.equal(res.errorKind, "timeout");
  assert.equal(res.errorName, "TimeoutError");
  assert.ok(elapsed < 10_000, `expected fast timeout termination, got ${elapsed}ms`);
  assert.deepEqual(res.logs, ["before-spin"]);
  assert.deepEqual(res.logEntries, [{ level: "info", text: "before-spin" }]);
});

await test("AbortSignal kills while(true){} and handles pre-aborted signals", async () => {
  const pre = new AbortController();
  pre.abort(new Error("already cancelled"));
  const rPre = await evalSync("1 + 1", { signal: pre.signal });
  assert.equal(rPre.ok, false);
  assert.equal(rPre.errorKind, "timeout");
  assert.equal(rPre.errorMessage, "already cancelled");

  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  const t0 = Date.now();
  const rt = Runtime.make({ maxSteps: 1_000_000_000 });
  const rSpin = await rt.execute("while (true) {}", { signal: ac.signal });
  const elapsed = Date.now() - t0;
  assert.equal(rSpin.ok, false);
  assert.equal(rSpin.errorKind, "timeout");
  assert.equal(rSpin.errorName, "AbortError");
  assert.ok(elapsed < 10_000, `expected fast abort termination, got ${elapsed}ms`);
});

await test("in-process fallback (worker: false) respects AbortSignal during async host call", async () => {
  const ac = new AbortController();
  const rt = Runtime.make({
    worker: false,
    globals: {
      hang: () => new Promise(() => {}),
    },
  });
  setTimeout(() => ac.abort(), 30);
  const res = await rt.execute("await hang(); return 1;", { signal: ac.signal });
  assert.equal(res.ok, false);
  assert.equal(res.errorKind, "timeout");
  assert.equal(res.errorName, "AbortError");
});

// 6. Full BJSS snapshot round-trip with v0.2 features
await test("BJSS snapshot round-trip preserves determinism, structured logs, undefined, and errorName", async () => {
  const sb1 = await Sandbox.start(
    `
    console.info("hop1");
    const r1 = Math.random();
    const t1 = Date.now();
    const v = await tools.fetch();
    console.warn("hop2");
    return { r1, t1, vUndef: v === undefined, r2: Math.random(), t2: Date.now() };
  `,
    {
      namespaces: { tools: [["fetch", 1]] },
      determinism: { nowMs: 1_700_000_000_000, seed: 777 },
    }
  );
  assert.equal(sb1.status, "pending");
  assert.deepEqual(sb1.logEntries, [{ level: "info", text: "hop1" }]);
  const bytes = sb1.toBytes();
  assert.ok(bytes.length > 0);
  const call = sb1.pendingCalls[0];

  const restored = await Sandbox.fromBytes(bytes);
  const done = restored.step([{ promiseId: call.promiseId, ok: true, value: undefined }]);
  assert.equal(done.ok, true);
  assert.equal(done.value.vUndef, true);
  assert.equal(done.value.t1, 1_700_000_000_000);
  assert.equal(done.value.t2, 1_700_000_000_000);
  assert.notEqual(done.value.r1, done.value.r2);
  assert.deepEqual(done.logEntries, [{ level: "warn", text: "hop2" }]);
});

await test("edge cases: mixed async+sync same namespace, exit(null/0/false), and worker:true completion", async () => {
  const seen = [];
  const rt = Runtime.make({
    globals: {
      tools: {
        fetch: async (k) => `val_${k}`,
      },
    },
    syncFns: {
      tools: {
        emit: (m) => seen.push(m),
      },
    },
  });
  const mix = await rt.execute(`
    tools.emit("before");
    const v = await tools.fetch("x");
    tools.emit("after:" + v);
    return v;
  `);
  assert.equal(mix.ok, true);
  assert.equal(mix.value, "val_x");
  assert.deepEqual(seen, ["before", "after:val_x"]);

  const exNull = await evalSync("exit(null);", { exit: true });
  assert.equal(exNull.ok, true);
  assert.equal(exNull.exited, true);
  assert.equal(exNull.value, null);

  const exZero = await evalSync("exit(0);", { exit: true });
  assert.equal(exZero.ok, true);
  assert.equal(exZero.exited, true);
  assert.equal(exZero.value, 0);

  const exFalse = await evalSync("exit(false);", { exit: true });
  assert.equal(exFalse.ok, true);
  assert.equal(exFalse.exited, true);
  assert.equal(exFalse.value, false);

  const workerOk = await rt.execute(`return await tools.fetch("w");`, { worker: true, timeoutMs: 2000 });
  assert.equal(workerOk.ok, true);
  assert.equal(workerOk.value, "val_w");
});

await test("0.2.1: per-iteration for-of / for-let closures, arguments, globalThis", async () => {
  const loops = await evalSync(`
    const ofFns = [];
    for (const x of [1, 2, 3]) ofFns.push(() => x);
    const letFns = [];
    for (let i = 0; i < 3; i++) letFns.push(() => i);
    const inFns = [];
    for (const k in { a: 1, b: 2 }) inFns.push(() => k);
    ({ of: ofFns.map(f => f()), let: letFns.map(f => f()), in: inFns.map(f => f()) });
  `);
  assert.equal(loops.ok, true);
  assert.deepEqual(loops.value, { of: [1, 2, 3], let: [0, 1, 2], in: ["a", "b"] });

  const argsRes = await evalSync(`
    function sumArgs(a) {
      const inner = () => arguments.length;
      return [a, arguments.length, arguments[0], arguments[2], inner()];
    }
    function restAndArgs(a, ...rest) {
      return [a, rest, arguments.length, arguments[1]];
    }
    ({ s: sumArgs(10, 20, 30), r: restAndArgs("x", "y", "z") });
  `);
  assert.equal(argsRes.ok, true);
  assert.deepEqual(argsRes.value, {
    s: [10, 3, 10, 30, 3],
    r: ["x", ["y", "z"], 3, "y"],
  });

  const rt = Runtime.make({
    globals: { seedVal: 7 },
  });
  const gtRes = await rt.execute(`
    globalThis.dynVal = 35;
    globalThis["bracketVal"] = 100;
    return [
      globalThis === globalThis.globalThis,
      typeof globalThis,
      globalThis.seedVal,
      dynVal,
      globalThis.dynVal,
      bracketVal,
      globalThis["bracketVal"],
    ];
  `);
  assert.equal(gtRes.ok, true);
  assert.deepEqual(gtRes.value, [true, "object", 7, 35, 35, 100, 100]);
});

await test("bugs published in 0.2.1: computed Map keys, self-spread, hoisting, var scope, undeclared names", async () => {
  const cases = {
    [`const m = new Map(); m.set("ab", 1); const a = "a"; m.get(a + "b")`]: 1,
    [`const m = new Map(); for (const w of "x y x".split(" ")) m.set(w, (m.get(w) || 0) + 1); [...m]`]: [["x", 2], ["y", 1]],
    [`(() => { let a = [1]; a = [...a, 2]; return a; })()`]: [1, 2],
    [`(() => { let o = { a: 1 }; o = { ...o, b: 2 }; return o; })()`]: { a: 1, b: 2 },
    [`(() => { return g(); function g() { return 7; } })()`]: 7,
    [`(() => { const f = () => x; const x = 5; return f(); })()`]: 5,
    [`(() => { if (true) { var a = 1; } return a; })()`]: 1,
    [`(() => { let s = 0; for (const i of [1, 2]) { try { if (i === 1) continue; } finally { s++; } } return s; })()`]: 2,
    [`(() => { try { return String(nope); } catch (e) { return e.name; } })()`]: "ReferenceError",
  };
  for (const [code, want] of Object.entries(cases)) {
    const r = await evalSync(code);
    assert.equal(r.ok, true, `${code}: ${r.error}`);
    assert.deepEqual(r.value, want, code);
  }
});

await test("clock and randomness come from the host, and can be pinned", async () => {
  const code = `({ now: Date.now(), r: Math.random() })`;
  const before = Date.now();
  const [a, b] = [await evalSync(code), await evalSync(code)];
  assert.ok(a.value.now >= before && a.value.now <= Date.now());
  assert.notEqual(a.value.r, b.value.r);
  const pin = { determinism: { nowMs: 1_700_000_000_000, seed: 7 } };
  assert.deepEqual((await evalSync(code, pin)).value, (await evalSync(code, pin)).value);
  assert.equal((await evalSync(code, pin)).value.now, 1_700_000_000_000);

  // The clock moves on while a script waits for the host
  const rt = Runtime.make({ globals: { sleep: (ms) => new Promise((r) => setTimeout(r, ms)) } });
  const waited = await rt.execute(`const t = Date.now(); await sleep(30); return Date.now() - t;`);
  assert.ok(waited.value >= 25 && waited.value < 5000, String(waited.value));
});

await test("runaway recursion and deep code never break the engine for the next caller", async () => {
  const paused = await Sandbox.start("await tools.wait(); return 7", { namespaces: { tools: [["wait", 1]] } });
  const deep = (n) => `const walk = (n) => n.c.map(walk).length; let t = { c: [] }; for (let i = 0; i < ${n}; i++) t = { c: [t] }; walk(t)`;
  const bad = [
    `const f = () => [1].forEach(f); f()`,
    `const f = () => "a".replace(/a/, f); f()`,
    `function* g() { yield* g(); } [...g()]`,
    `function* g() { for (const x of g()) yield x; } [...g()]`,
    `const o = { toString() { return String(o); } }; String(o)`,
    `const o = { toJSON() { return JSON.stringify(o); } }; JSON.stringify(o)`,
    `const f = () => f.apply(null, []); f()`,
    `const f = () => f.bind(null)(); f()`,
    `let a = []; for (let i = 0; i < 3000; i++) a = [a]; String(a)`,
    `JSON.parse("[1,[1]]", function (k, v) { if (k === "0" && Array.isArray(this[1])) this[1] = this; return v; })`,
    `${"new ".repeat(3000)}Map`,
    `let a = 1; ${"(a+".repeat(3000)}a${")".repeat(3000)}`,
    `${"(() => ".repeat(300)}1${")".repeat(300)}`,
    deep(500),
  ];
  for (const code of bad) {
    const r = await evalSync(code);
    assert.equal(r.ok, false, code.slice(0, 60));
    assert.doesNotMatch(r.error, /crashed the engine/, code.slice(0, 60));
  }
  // A script can catch the overflow and go on, as a promise does
  assert.equal((await evalSync(`const f = () => new Promise(f); f() instanceof Promise`)).value, true);
  assert.deepEqual((await evalSync(`const f = () => { try { [1].map(f); } catch {} }; f(); [1, 2].sort(f)`)).value, [1, 2]);
  assert.equal((await evalSync(deep(100))).value, 1);
  // Chained bind uses only the VM frame stack and does not hit the native stack limit
  assert.equal((await evalSync(`let f = () => 1; for (let i = 0; i < 300; i++) f = f.bind(null); f()`)).value, 1);
  // A long row of operators does not nest
  assert.equal((await evalSync(`let a = 1; ${"a + ".repeat(3000)}a`)).value, 3001);
  assert.equal(paused.step([{ promiseId: paused.pendingCalls[0].promiseId, ok: true }]).value, 7);
});

await test("built-ins on long strings count towards maxSteps", async () => {
  const s = `const s = "a".repeat(2e6), t = "a".repeat(2e6), n = "1".repeat(2e6), u = "é".repeat(1e6), m = new Map(), o = {};`;
  const loops = [
    `s === t`, `s < t`, `s == t`, `s.toUpperCase()`, `s.trim()`, `s.startsWith(t)`, `m.has(s)`, `o[s]`, `s in o`, `+n`, `n * 1`,
    `u[9e5]`, `u.charCodeAt(9e5)`, `JSON.stringify(s)`, `s + "b"`, `/(a*)b/.test("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")`,
  ];
  const t0 = Date.now();
  for (const expr of loops) {
    const r = await evalSync(`${s} for (;;) { ${expr}; }`, { maxSteps: 200_000 });
    assert.equal(r.errorKind, "step_limit", `${expr}: ${r.error}`);
  }
  // Linear time, even when the needle almost matches everywhere
  assert.equal((await evalSync(`"a".repeat(1e6).indexOf("a".repeat(50000) + "b")`)).value, -1);
  assert.ok(Date.now() - t0 < 20_000, `${Date.now() - t0} ms`);
  // Ordinary loops over long text stay well inside the default limit
  const text = `const s = "abcdefghij".repeat(20000); let n = 0;`;
  assert.equal((await evalSync(`${text} for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 97 && s.charAt(i) === "a") n++; n`)).value, 20000);
  assert.equal((await evalSync(`let s = ""; for (let i = 0; i < 100000; i++) s += "x"; s.length`)).value, 100000);
});

await test("host functions receive arguments as they were at the time of the call", async () => {
  const seen = [];
  const rt = Runtime.make({
    syncFns: { emit: (x) => seen.push(x) },
    globals: { save: async (x) => { seen.push(x); return x; } },
  });
  const r = await rt.execute(`
    const o = { n: 0 }; for (let i = 0; i < 3; i++) { o.n = i; emit(o); }
    const p = save(o); o.n = 9; const back = await p; return [back.n, back === o, o.n];`);
  assert.deepEqual(r.value, [2, false, 9]);
  assert.deepEqual(seen, [{ n: 0 }, { n: 1 }, { n: 2 }, { n: 2 }]);
  const cyc = await rt.execute(`const o = {}; o.o = o; try { await save(o); } catch (e) { return e.name; }`);
  assert.equal(cyc.value, "TypeError");
});

await test("a result that cannot be turned into JSON is an error, not null", async () => {
  for (const [setup, value, want] of [
    [`const a = {}; a.a = a;`, `a`, /circular/],
    [`let a = []; for (let i = 0; i < 6000; i++) a = [a];`, `a`, /depth/],
    [``, `({ toJSON() { throw new Error("boom"); } })`, /boom/],
    [``, `({ get a() { while (1); } })`, /StepBudgetExceeded/],
  ]) {
    for (const r of [await evalSync(`${setup} ${value}`), await Runtime.make().execute(`${setup} return ${value};`)]) {
      assert.equal(r.ok, false, value);
      assert.match(r.error, want);
    }
  }
});

await test("large arrays survive a host call", async () => {
  const rt = Runtime.make({ globals: { f: async (x) => x } });
  const r = await rt.execute(`const a = []; for (let i = 0; i < 700000; i++) a.push(i); await f(1); return [a.length, a[699999]];`);
  assert.deepEqual(r.value, [700000, 699999], r.error);
});

await test("the same built-ins as every other host of the engine", async () => {
  // conformance/suites/35_names_globals.js checks the same list with the command line
  const library = `[[3, 1, 2].toSorted().join(""), [...new Set([1]).union(new Set([2]))].join(""), Object.keys(Object.groupBy([1, 2], (v) => "k" + v)).join(""),
    structuredClone({ a: [new Map([[1, 2]])] }).a[0].get(1), Uint8Array.from([2, 1]).toSorted().join(""), [1, 2].values().map((v) => v * 2).toArray().join(""), typeof hasOwnProperty, ((undefined) => undefined)(5)]`;
  const want = [[], ["123", "12", "k1k2", 2, "12", "24", "function", 5]];
  const code = `[${MISSING_BUILT_INS}, ${library}]`;
  for (const options of [{}, { worker: true }]) {
    const r = await evalSync(code, options);
    assert.deepEqual(r.value, want, r.error);
    const e = await Runtime.make(options).execute(`await null; return ${code};`);
    assert.deepEqual(e.value, want, e.error);
  }
  const asserted = await evalSync(`console.assert(1 < 2, "no"); console.assert(false, "why", 2);`);
  assert.deepEqual(asserted.logEntries, [{ level: "error", text: "Assertion failed: why 2" }], asserted.error);
  // Also when a snapshot lies between the start and the first use
  const sb = await Sandbox.start(`await wait(); return ${code};`, { asyncFns: [["wait", 1]] });
  const back = await Sandbox.fromBytes(sb.toBytes());
  assert.deepEqual(back.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: true }]).value, want);
});

await test("rejected promises that nobody handles are listed", async () => {
  const script = `Promise.reject(new RangeError("a")); Promise.reject(2).catch(() => {}); (async () => { await 0; null.x; })();`;
  const errors = [
    { errorKind: "runtime", errorName: "RangeError", errorMessage: "a", error: "RangeError: a" },
    { errorKind: "runtime", errorName: "TypeError", errorMessage: "Cannot read properties of null (reading 'x')", error: "TypeError: Cannot read properties of null (reading 'x')" },
  ];
  for (const options of [{}, { worker: true }]) {
    const r = await evalSync(`${script} 7`, options);
    assert.deepEqual([r.ok, r.value, r.unhandledRejections], [true, 7, errors]);
    const e = await Runtime.make(options).execute(`${script} await null; await null; return 7;`);
    assert.deepEqual([e.ok, e.value, e.unhandledRejections], [true, 7, errors]);
  }
  // Results without any do not have the field, also when the script itself ends with a rejection
  assert.equal("unhandledRejections" in (await evalSync("1")), false);
  const own = await Runtime.make().execute(`throw new Error("own");`);
  assert.deepEqual([own.ok, own.error, "unhandledRejections" in own], [false, "Error: own", false]);

  // The case that went unseen: a callback of a host call fails
  const fetching = { globals: { fetch: async () => ({ status: 200 }), later: async () => 1 } };
  const f = await Runtime.make(fetching).execute(`fetch("/a").then((r) => r.body.length); await later(); await later(); return "done";`);
  assert.equal(f.value, "done");
  assert.deepEqual(f.unhandledRejections.map((e) => e.errorName), ["TypeError"]);

  // A sandbox collects them step by step, and a snapshot does not report them again
  let sb = await Sandbox.start(`Promise.reject("one"); globalThis.p = Promise.reject("two"); await wait(); p.catch(() => {}); Promise.reject("three"); await wait(); return 1;`, { asyncFns: [["wait", 1]] });
  const texts = (s) => s.unhandledRejections.map((e) => e.error);
  assert.deepEqual(texts(sb), ["one", "two"]);
  const back = await Sandbox.fromBytes(sb.toBytes());
  assert.deepEqual(texts(back.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: true }])), ["three"]);
  sb = sb.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: true }]);
  sb = sb.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: true }]);
  assert.deepEqual([sb.value, texts(sb)], [1, ["one", "two", "three"]]);

  // Their number is limited for each step, and their text by the memory limit
  assert.equal((await evalSync(`for (let i = 0; i < 5000; i++) Promise.reject(i); 1`)).unhandledRejections.length, 100);
  const flood = await Runtime.make({ globals: { tick: async () => 1 }, maxMemoryBytes: 1 << 20 }).execute(`const s = "x".repeat(200_000); for (;;) { Promise.reject(s); await tick(); }`);
  assert.deepEqual([flood.ok, flood.errorKind], [false, "memory"]);
});

console.log(`\n${runtimeName}: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

const PRE = `const log = [], L = (...a) => { log.push(a); };
const t = async (f) => { try { return ["ok", await f()]; } catch (e) { return e && e.name || e; } };
const run = async (it, ...steps) => { const out = []; for (const [how, v] of steps) out.push(await t(async () => { const r = await it[how](v); return [r.value, r.done]; })); return out; };
const tick = async (n) => { while (n--) await null; };
const later = (v, n = 3) => tick(n).then(() => v);
`;
const T = (name, code) => ({ name, async: true, code: PRE + code });

export default {
  id: "21_async_generators",
  title: "Async Generators and for await",
  spec: "ECMA-262 §14.7.5, §15.6, §27.1.6, §27.6",
  tests: [
    T("next_values_and_awaits", `
      async function* g(a) { const x = yield a; L(x); const y = await later(5); const z = yield y + x; L(z); return later("end"); }
      return [await run(g(1), ["next", "lost"], ["next", 10], ["next", 20], ["next"]), log];`),
    T("requests_are_queued", `
      async function* g() { L("start"); yield 1; await tick(2); yield 2; L("last"); return 3; }
      const it = g(); const all = [it.next(), it.next(), it.next(), it.next(), it.return(9)]; L("sync"); return [await Promise.all(all), log];`),
    T("order_of_microtasks", `
      async function* g() { L("a"); yield "v"; L("b"); await null; L("c"); yield later("w", 1); L("d"); }
      const clock = (async () => { for (let i = 0; i < 16; i++) { L(i); await null; } })();
      const it = g(); it.next().then((r) => L("r1", r.value)); it.next().then((r) => L("r2", r.value)); it.next().then((r) => L("r3", r.done)); await clock; return log;`),
    T("order_of_a_for_await_loop", `
      const clock = (async () => { for (let i = 0; i < 24; i++) { L(i); await null; } })();
      async function* g() { yield 1; yield 2; }
      const a = (async () => { for await (const x of g()) L("gen", x); L("gen end"); })();
      const b = (async () => { for await (const x of [1, later(2, 1)]) L("arr", x); L("arr end"); })();
      await Promise.all([a, b, clock]); return log;`),
    T("order_of_async_yield_star", `
      const clock = (async () => { for (let i = 0; i < 30; i++) { L(i); await null; } })();
      async function* inner() { yield 1; return 2; } async function* g() { L("r", yield* inner()); yield* [3]; }
      const it = g(); for (let i = 0; i < 4; i++) it.next().then((r) => L("n", r.value, r.done)); await clock; return log;`),
    T("return_and_throw", `
      async function* g() { try { yield 1; yield 2; } catch (e) { L("c", e); yield "caught"; } finally { L("f"); await tick(1); L("f2"); } }
      return [await run(g(), ["next"], ["return", later(7)], ["next"]), await run(g(), ["next"], ["throw", "e"], ["next"], ["next"]), await run(g(), ["return", later(1)], ["next"]), await run(g(), ["throw", "x"], ["next"], ["throw", "y"], ["return", 2]),
        await run(g(), ["next"], ["return", Promise.reject("rej")], ["next"], ["next"]), await run(g(), ["return", Promise.reject("early")], ["next"]), log];`),
    T("errors_in_the_body", `
      async function* g() { yield 1; throw new RangeError("x"); } async function* h() { yield Promise.reject(new URIError("y")); } async function* k() { try { yield Promise.reject("z"); } catch (e) { yield "got " + e; } }
      async function* r() { return Promise.reject("ret"); }
      return [await run(g(), ["next"], ["next"], ["next"]), await run(h(), ["next"], ["next"]), await run(k(), ["next"], ["next"]), await run(r(), ["next"], ["next"])];`),
    T("a_rejection_keeps_the_variable", `
      async function* g() { let x = 1; try { x = await Promise.reject("e"); } catch {} yield x; } return (await g().next()).value;`),
    T("delegation", `
      async function* inner() { try { L("in", yield 1); L("in", yield 2); return "r"; } finally { L("fin"); } }
      async function* g() { const r = yield* inner(); L("r", r); yield* [later(3), 4]; yield* (function* () { try { yield 5; } finally { L("sync fin"); } })(); return "end"; }
      return [await run(g(), ["next"], ["next", "a"], ["next", "b"], ["next"], ["next"], ["next"], ["next"]), await run(g(), ["next"], ["return", "q"], ["next"]), log];`),
    T("delegation_to_objects", `
      const it = (o) => ({ [Symbol.asyncIterator]: () => ({ next: (v) => { L("next", v); return { value: 1, done: false }; }, ...o }) });
      const sit = (o) => ({ [Symbol.iterator]: () => ({ next: (v) => { L("snext", v); return { value: 1, done: false }; }, ...o }) });
      const g = async function* (x) { try { const r = yield* x; L("result", r); return "R" + r; } catch (e) { L("caught", e && e.name || e); yield "c"; } finally { L("fin"); } };
      const out = [];
      for (const mk of [it, sit]) for (const o of [{}, { return: (v) => { L("ret", v); return { value: "rv", done: true }; } }, { return: (v) => ({ value: "more", done: false }) }, { throw: (v) => ({ value: "tv", done: true }) }, { throw: (v) => { throw new RangeError(v); } }, { return: () => 1 }, { next: () => 5 }, { next: () => { throw new URIError("n"); } }])
        for (const how of ["return", "throw"]) out.push(await run(g(mk(o)), ["next"], [how, 5], ["next"]));
      out.push(await run(g(sit({ next: () => ({ value: Promise.reject("vr"), done: false }), return: () => { L("closed"); return {}; } })), ["next"], ["next"]));
      out.push(await run(g(5), ["next"]), await run(g({ [Symbol.asyncIterator]: 1 }), ["next"]), await run(g({ [Symbol.asyncIterator]: () => 1 }), ["next"]));
      return [out, log];`),
    T("for_await_over_everything", `
      const out = []; const push = async (src) => { for await (const x of src) out.push(x); };
      await push([1, later(2), 3]); await push((async function* () { yield 4; yield later(5); })()); await push("ab"); await push(new Map([[1, 2]])); await push({ [Symbol.asyncIterator]() { let i = 0; return { next: () => ({ value: i, done: i++ >= 2 }) }; } });
      await push({ [Symbol.asyncIterator]: undefined, [Symbol.iterator]: () => [7][Symbol.iterator]() });
      let v; const o = {}; for await (v of [1, 2]); for await (o.p of [3]); for await ([v, o.q = 9] of [[4]]); for await (const { a, ...r } of [{ a: 1, b: 2 }]) out.push(a, r); for await (var w of [8]); return [out, v, o, w];`),
    T("for_await_closes", `
      const mk = (o) => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ value: 1, done: false }), ...o }) });
      const out = []; for (const o of [{}, { return: async () => { L("closed"); await tick(2); L("closed late"); return {}; } }, { return: () => 1 }, { return: () => Promise.reject(new RangeError("r")) }, { return: () => { throw new URIError("s"); } }, { return: null }, { return: 7 }]) {
        out.push(await t(async () => { for await (const x of mk(o)) break; return "broke"; }), await t(async () => { for await (const x of mk(o)) return "R"; }), await t(async () => { for await (const x of mk(o)) throw new SyntaxError("b"); }));
        out.push(await t(async () => { a: for (const y of [1, 2]) for await (const x of mk(o)) { L("y", y); continue a; } return "cont"; }), await t(async () => { for await (const [x] of mk(o)); }));
      }
      return [out, log];`),
    T("for_await_failures", `
      const mk = (next) => ({ [Symbol.asyncIterator]: () => ({ next, return() { L("no"); return {}; } }) }); const out = [];
      for (const src of [5, null, {}, mk(() => 1), mk(() => { throw new RangeError("n"); }), mk(async () => { throw new URIError("n"); }), mk(() => ({ get done() { throw new SyntaxError("d"); } })), mk(() => ({ done: false, get value() { throw new RangeError("v"); } })), mk(1), [Promise.reject("in array")]])
        out.push(await t(async () => { for await (const x of src) L(x); }));
      const s = { [Symbol.iterator]: () => ({ next: () => ({ value: Promise.reject("rejected"), done: false }), return() { L("sync closed"); return {}; } }) };
      out.push(await t(async () => { for await (const x of s); })); return [out, log];`),
    T("for_await_control_flow", `
      const out = []; const src = async function* () { try { for (let i = 0; i < 6; i++) yield i; } finally { L("fin"); } };
      for await (const x of src()) { if (x === 1) continue; if (x === 4) break; out.push(() => x); }
      const f = async () => { for await (const a of src()) for await (const b of src()) { if (b === 2) return [a, b]; try { continue; } finally { L("tf", b); } } };
      const g = async () => { for await (const a of src()) { try { throw a; } catch (e) { if (e === 2) return "e" + e; } finally { await tick(1); L("x", a); } } };
      return [out.map((h) => h()), await f(), await g(), log];`),
    T("yield_inside_for_await", `
      const src = async function* (n) { try { for (let i = 0; ; i++) yield n + i; } finally { L(n + "fin"); await tick(1); L(n + "fin late"); } };
      async function* g() { for await (const a of src("a")) for await (const b of src("b")) yield a + b; }
      return [await run(g(), ["next"], ["next"], ["return", "r"], ["next"]), await run(g(), ["next"], ["throw", "t"], ["next"]), log];`),
    T("objects_and_prototypes", `
      async function* g(a) {} const it = g(), GP = Object.getPrototypeOf(g.prototype), AIP = Object.getPrototypeOf(GP);
      return [Object.getPrototypeOf(it) === g.prototype, it instanceof g, String(it), it[Symbol.asyncIterator]() === it, it[Symbol.iterator], Object.getOwnPropertyNames(GP).filter((k) => k !== "constructor").sort(), AIP.hasOwnProperty(Symbol.asyncIterator), AIP[Symbol.asyncIterator].name, Object.keys(it), g.length, it.next.name, it.next.length, it.return.length,
        await t(() => new g()), await t(() => GP.next.call({})), await t(() => GP.return.call(undefined)), (() => { try { GP.next.call(1).catch(() => {}); return "promise"; } catch { return "threw"; } })(), it.next() instanceof Promise];`),
    T("methods_and_this", `
      class C { #v = 1; async *m(n) { for (let i = 0; i < n; i++) yield this.#v + i; } static async *s() { yield* new C().m(2); } async *[Symbol.asyncIterator]() { yield* this.m(3); } }
      const o = { async *a() { yield arguments.length; yield (() => this.k)(); }, k: 4, async *["x" + 1]() { yield 1; } }; const out = [];
      for await (const x of new C()) out.push(x); for await (const x of C.s()) out.push(x); for await (const x of o.a(1, 2)) out.push(x); for await (const x of o.x1()) out.push(x);
      const e = async function* named() { yield named.name; }; for await (const x of e()) out.push(x); return out;`),
    T("parameters_run_at_the_call", `
      async function* bad(a = (() => { throw new RangeError("p"); })()) { yield 1; } let sync = "no"; try { bad(); } catch (e) { sync = e.name; } return sync;`),
    T("thenables", `
      const th = (v) => ({ then(f) { L("then"); f(v); } });
      async function* g() { const a = await th(1); const b = yield th(2); return th(a + b); } return [await run(g(), ["next"], ["next", 5]), log];`),
    T("requests_during_the_end", `
      async function* g() { try { yield 1; } finally { await tick(2); } } const it = g(); await it.next();
      const p = [it.return(1), it.next(), it.return(later(2)), it.throw("t").catch((e) => "c" + e), it.next(), it.return(Promise.reject("rr")).catch((e) => e)]; return await Promise.all(p);`),
  ],
};

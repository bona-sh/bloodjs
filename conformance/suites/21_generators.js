const PRE = `const log = [], L = (...a) => { log.push(a); };
const t = (f) => { try { return ["ok", f()]; } catch (e) { return e.name || e; } };
const run = (it, ...steps) => steps.map(([how, v]) => t(() => { const r = it[how](v); return [r.value, r.done]; }));
`;
const T = (name, code) => ({ name, code: PRE + code });

export default {
  id: "21_generators",
  title: "Generators",
  spec: "ECMA-262 §15.5, §27.3, §27.5",
  tests: [
    T("next_and_values", `
      function* g(a, b = a + 1) { const x = yield a; L(x); const y = yield b + x; L(y); return "end"; }
      const it = g(1);
      return [run(it, ["next", "lost"], ["next", 10], ["next", 20], ["next", 30], ["next"]), log];`),
    T("yield_in_every_position", `
      function* g() {
        const o = { a: yield 1, [yield 2]: yield 3, ...(yield 4) };
        const arr = [yield, , yield 5, ...(yield 6)];
        let n = 1; n += yield 7; n = n + (yield 8) * (yield 9);
        const s = \`a\${yield 10}b\${yield 11}\`;
        const c = (yield 12) ? yield 13 : yield 14;
        const f = (...x) => x; const r = f(yield 15, ...(yield 16), yield 17);
        const [p = yield 18, { q = yield 19 }] = [undefined, {}];
        let z; ({ z = yield 20 } = {}); [z, o[yield 21]] = [z + 1, "w"];
        if (yield 22) L("if"); while (yield 23) L("while"); for (let i = yield 24; i < (yield 25); i += yield 26) L(i);
        switch (yield 27) { case yield 28: L("case"); }
        const nul = (yield 29) ?? (yield 30); const t2 = (yield 31) || (yield 32), cm = (yield 33, yield 34);
        const nested = yield yield 35; const neg = -(yield 36); const ty = typeof (yield 37);
        return [o, arr, n, s, c, r, p, q, z, nul, t2, cm, nested, neg, ty];
      }
      const it = g(); const feed = { 1: "A", 2: "k", 3: "V", 4: { e: 1 }, 5: "five", 6: [7, 8], 7: 2, 8: 3, 9: 4, 10: "x", 11: "y", 12: false, 13: 0, 14: "no", 15: 1, 16: [2, 3], 17: 4, 18: "dp", 19: "dq", 20: 5, 21: "late", 22: 1, 23: 0, 24: 0, 25: 2, 26: 1, 27: 5, 28: 5, 29: null, 30: "n", 31: 0, 32: "or", 33: 1, 34: 2, 35: "again", 36: 6, 37: "s" };
      const seen = []; let r = it.next(), k = 0; while (!r.done && k++ < 80) { seen.push(r.value); r = it.next(feed[r.value]); }
      return [seen, r.value, log];`),
    T("return_and_throw_before_the_start", `
      function* g() { L("ran"); try { yield 1; } finally { L("f"); } }
      return [run(g(), ["return", 5], ["next"]), run(g(), ["throw", new RangeError("x")], ["next"], ["throw", new URIError("y")], ["return", 6]), log];`),
    T("return_runs_finally", `
      function* g() { try { try { yield 1; } finally { L("in"); yield 2; L("in2"); } } catch (e) { L("never"); } finally { L("out"); } }
      function* over() { try { yield 1; } finally { return "mine"; } }
      function* again() { for (;;) { try { yield 1; } finally { continue; } } }
      function* thrown() { try { yield 1; } finally { throw new RangeError("f"); } }
      return [run(g(), ["next"], ["return", 7], ["next"], ["next"]), run(over(), ["next"], ["return", 7], ["next"]), run(again(), ["next"], ["return", 7], ["return", 8], ["next"]), run(thrown(), ["next"], ["return", 1], ["next"]), log];`),
    T("throw_is_caught_inside", `
      function* g() { let n = 0; for (;;) { try { const v = yield n; n += v; } catch (e) { L(e); n = e === "stop" ? -1 : 100; if (n < 0) return "stopped"; } } }
      return [run(g(), ["next"], ["next", 2], ["throw", "a"], ["next", 1], ["throw", "stop"], ["throw", "late"]), log];`),
    T("return_keeps_the_value_from_finally_writes", `
      function* g() { let x = 1; try { x = yield x; yield x; } finally { x = 99; } }
      return run(g(), ["next"], ["next", 2], ["return", 3]);`),
    T("return_closes_loops_and_patterns", `
      const mk = (name) => ({ [Symbol.iterator]: () => ({ i: 0, next() { return { value: name + this.i++, done: false }; }, return() { L(name + " closed"); return {}; } }) });
      function* loop() { for (const a of mk("a")) for (const b of mk("b")) yield a + b; }
      function* pat() { const [x = 1, y = yield "d"] = { [Symbol.iterator]: () => ({ next: () => ({ value: undefined, done: false }), return() { L("pat closed"); return {}; } }) }; yield x + y; }
      return [run(loop(), ["next"], ["next"], ["return", 1], ["next"]), run(pat(), ["next"], ["return", 2]), run(pat(), ["next"], ["throw", "e"]), run(pat(), ["next"], ["next", 5], ["return", 6]), log];`),
    T("delegation", `
      function* inner() { try { const a = yield 1; L("a", a); const b = yield 2; L("b", b); return "r"; } finally { L("fin"); } }
      function* g() { const r = yield* inner(); L("r", r); yield* [3, 4]; yield* "xy"; yield* new Set([5]); return yield* (function* () { return 6; })(); }
      return [run(g(), ["next"], ["next", "A"], ["next", "B"], ["next"], ["next"], ["next"], ["next"], ["next"], ["next"]), log];`),
    T("delegation_return_and_throw", `
      const it = (o) => ({ [Symbol.iterator]: () => ({ next: (v) => { L("next", v); return { value: 1, done: false }; }, ...o }) });
      const g = function* (x) { try { const r = yield* x; L("result", r); return "R" + r; } catch (e) { L("caught", e.name || e); yield "c"; } finally { L("fin"); } };
      const out = [];
      out.push(run(g(it({})), ["next", 0], ["return", 5], ["next"]));
      out.push(run(g(it({})), ["next"], ["throw", "e"], ["next"], ["next"]));
      out.push(run(g(it({ return: (v) => { L("ret", v); return { value: "rv", done: true }; } })), ["next"], ["return", 5], ["next"]));
      out.push(run(g(it({ return: (v) => { L("ret", v); return { value: "more", done: false }; } })), ["next"], ["return", 5], ["next", 9]));
      out.push(run(g(it({ throw: (v) => { L("thr", v); return { value: "tv", done: true }; } })), ["next"], ["throw", 5], ["next"]));
      out.push(run(g(it({ throw: (v) => { throw new RangeError(v); } })), ["next"], ["throw", 5], ["next"]));
      out.push(run(g(it({ return: (v) => { L("ret", v); return {}; } })), ["next"], ["throw", 5], ["next"]));
      out.push(run(g(it({ return: () => 1 })), ["next"], ["return", 5]), run(g(it({ throw: 1 })), ["next"], ["throw", 5]), run(g(it({ next: () => 1 })), ["next"]), run(g(5), ["next"]));
      return [out, log];`),
    T("delegation_passes_results_through", `
      let gets = 0; const res = { get value() { gets++; return "v"; }, get done() { L("done"); return false; }, extra: 1 };
      const x = { [Symbol.iterator]: () => ({ next: () => res }) };
      function* g() { yield* x; } function* h() { yield* g(); }
      const r = h().next(); const same = r === res; const n = gets; const [first] = h();
      return [same, n, first, gets, log.length];`),
    T("running_generator", `
      let it; function* g() { L(t(() => it.next()), t(() => it.return(1)), t(() => it.throw(1))); yield 1; }
      it = g(); const a = run(it, ["next"], ["next"]);
      function* self() { yield* it2; } const it2 = self();
      return [a, run(it2, ["next"], ["next"]), log];`),
    T("iterates_like_any_iterable", `
      function* g(n) { try { for (let i = 0; i < n; i++) yield i; return "unused"; } finally { L("fin" + n); } }
      const [a, b] = g(5), [c, ...rest] = g(4); for (const x of g(9)) if (x === 2) break;
      return [[...g(3)], a, b, c, rest, Array.from(g(3), (x) => x * 2), Math.max(...g(4)), [...new Set(g(2))], Object.fromEntries((function* () { yield ["k", 1]; })()), new Map((function* () { yield [1, 2]; })()).get(1), log];`),
    T("objects_and_prototypes", `
      function* g() {} const it = g(), GP = Object.getPrototypeOf(g.prototype), IP = Object.getPrototypeOf(GP);
      const own = function* () {}; own.prototype = { hi: 1 }; const none = function* () {}; none.prototype = null;
      return [Object.getPrototypeOf(it) === g.prototype, it instanceof g, String(it), Object.prototype.toString.call(it), it[Symbol.iterator]() === it, typeof it, GP[Symbol.toStringTag], Object.getOwnPropertyNames(GP).filter((k) => k !== "constructor").sort(), IP === Object.getPrototypeOf(Object.getPrototypeOf([].values())),
        Object.getOwnPropertyNames(g.prototype), "prototype" in g, g.hasOwnProperty("prototype"), own().hi, Object.getPrototypeOf(none()) === GP, Object.keys(it), JSON.stringify(it), g.name, g.length, it.next.name, it.next.length, it.return.length, it.throw.length, t(() => new g()), t(() => GP.next.call({})), t(() => GP.next.call(undefined)), t(() => GP.return.call([].values()))];`),
    T("methods", `
      const o = { *a(x) { yield x; yield this.k; }, k: 3, *["b" + 1]() { yield "b"; }, *"c d"() { yield "c"; }, *5() { yield 5; }, *get() { yield "get"; }, *[Symbol.iterator]() { yield* [1, 2]; }, async: 1, yield: 2 };
      class C { #p = 7; *m() { yield this.#p; } static *s() { yield "s"; } *#q() { yield "q"; } q() { return [...this.#q()]; } *[Symbol.iterator]() { yield* this.m(); } *static() { yield "st"; } }
      class D extends C { *m() { yield* super.m(); yield 8; } }
      return [[...o.a(1)], [...o.b1()], [...o["c d"]()], [...o[5]()], [...o.get()], [...o], o.yield, [...new C()], [...C.s()], new C().q(), [...new D()], [...new C().static()], o.a.name, o.b1.name, t(() => new o.a())];`),
    T("arguments_this_and_closures", `
      function* g() { const f = () => [this.v, arguments.length, arguments[1]]; yield f(); let n = 0; const inc = () => ++n; yield inc; yield n; arguments[0] = 1; yield [...arguments]; }
      const it = g.call({ v: 9 }, 5, 6); const a = it.next().value; const inc = it.next().value; inc(); inc();
      function* fns() { for (let i = 0; i < 3; i++) yield () => i; for (var j = 0; j < 2; j++) yield () => j; }
      return [a, it.next().value, it.next().value, [...fns()].map((f) => f())];`),
    T("parameters_run_at_the_call", `
      function* g(a = L("default"), { b } = { b: L("b") }) { L("body"); yield b; }
      const it = g(); const n = log.length; it.next();
      function* bad(a = (() => { throw new RangeError("p"); })()) { yield 1; } function* pat({ x }) { yield x; }
      return [n, log, t(() => bad()), t(() => pat())];`),
    T("hoisting_and_expressions", `
      const it = later(); function* later() { yield inner(); function inner() { return "h"; } }
      const e = function* named(n) { if (n) { yield n; yield* named(n - 1); } };
      return [it.next().value, [...e(3)], e.name, (function* () { yield 1; }()).next().value];`),
    T("infinite_and_recursive", `
      function* nat() { let i = 0; while (true) yield i++; } function* take(n, it) { for (const x of it) { if (n-- <= 0) return; yield x; } }
      const tree = (d) => d ? { l: tree(d - 1), v: d, r: tree(d - 1) } : null; function* walk(n) { if (n) { yield* walk(n.l); yield n.v; yield* walk(n.r); } }
      function* perms(a, n = a.length) { if (n <= 1) yield a.slice(); else for (let i = 0; i < n; i++) { yield* perms(a, n - 1); const j = n % 2 ? 0 : i; [a[n - 1], a[j]] = [a[j], a[n - 1]]; } }
      return [[...take(5, nat())], [...walk(tree(4))].join(""), [...perms([1, 2, 3])].join("|")];`),
    T("errors_end_a_generator", `
      function* g() { yield 1; null.x; } const it = g();
      function* loop() { for (const x of [1, 2, 3]) { yield x; if (x === 2) throw new SyntaxError("s"); } }
      return [run(it, ["next"], ["next"], ["next"], ["throw", "z"]), run(loop(), ["next"], ["next"], ["next"], ["next"])];`),
    T("yield_and_operators", `
      function* g() { const a = yield\n1; const re = yield /b\\/c/g; const o = { yield: 4 }; const d = o.yield / 2 / 1; yield d; const x = [yield], y = (yield) + 1; return [a, re, x, y]; }
      return run(g(), ["next"], ["next", "a"], ["next", "re"], ["next"], ["next", 1], ["next", 2]).map(String);`),
  ],
};

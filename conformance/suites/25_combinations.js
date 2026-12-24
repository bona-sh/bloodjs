// Features that meet: symbol keys with attributes, generators with everything that calls back, templates.
const PRE = `"use strict"; const s = Symbol("s"), t = Symbol("t"), R = Reflect;
const D = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d && [typeof d.value === "function" ? [d.value.name, d.value.length] : d.value, typeof d.get, typeof d.set, d.writable, d.enumerable, d.configurable]; };
const E = (f) => { try { return ["ok", f()]; } catch (e) { return e.name; } };
const names = (o) => R.ownKeys(o).map(String);
function* g() { yield 1; yield 2; }
`;
const T = (name, code) => ({ name, code: PRE + code });
const A = (name, code) => ({ name, async: true, code: PRE + code });

export default {
  id: "25_combinations",
  title: "Features That Meet",
  spec: "ECMA-262 §6.1.7, §10.1, §27",
  tests: [
    T("symbol_keys_have_attributes", `
      const o = Object.defineProperty({}, s, { value: 1 }), p = Object.create({}, { [s]: { value: 1, enumerable: true }, a: { value: 2 } });
      const q = Object.defineProperties({}, { [s]: { get() { return 7; }, configurable: true } });
      return [D({ [s]: 1 }, s), D(o, s), Object.keys(o), E(() => { o[s] = 2; }), E(() => Object.defineProperty(o, s, { value: 2 })), D(p, s), D(p, "a"), q[s], D(q, s), E(() => { q[s] = 1; })];`),
    T("symbol_keys_follow_levels", `
      const f = Object.freeze({ [s]: 1 }), c = Object.seal({ [s]: 1 }), p = Object.preventExtensions({ [s]: 1 }); c[s] = 3;
      return [E(() => { f[s] = 2; }), E(() => { f[t] = 2; }), E(() => delete f[s]), E(() => delete c[s]), c[s], Object.isFrozen(p), delete p[s], Object.isFrozen(p),
        E(() => { Object.freeze([1])[s] = 1; }), E(() => { const h = () => {}; h[s] = 1; Object.freeze(h); h[s] = 2; }), D(f, s), D(c, s)];`),
    T("own_keys_order_and_copies", `
      const o = { a: 1, [s]: 2, 3: 3, b: 4, [t]: 5 }, hidden = Object.defineProperty({ [t]: 1 }, s, { value: 1 });
      const d = Object.getOwnPropertyDescriptors({ a: 1, [s]: 2, get [t]() { return 1; } });
      return [names(o), names(d), typeof d[t].get, names({ ...hidden }), names(Object.assign({}, hidden, { [s]: 3 })), names(Object.freeze([1, 2])), Object.fromEntries([[s, 1]])[s], JSON.stringify(Object.freeze({ [s]: 1, a: s, b: 2 }))];`),
    T("reflect_with_symbol_keys", `
      const f = Object.freeze({ [s]: 1 }), ro = Object.defineProperty({}, s, { value: 1 });
      return [R.has(f, s), R.has({}, s), R.get(f, s), R.set({}, s, 1), R.set(f, s, 2), R.deleteProperty({ [s]: 1 }, s), R.deleteProperty(f, s), R.defineProperty(Object.freeze({}), s, { value: 1 }), R.set(Object.create(ro), s, 2), R.set({}, s, 2, ro)];`),
    T("symbol_properties_of_functions_and_arrays", `
      class C { static [s]() {} static [Symbol.hasInstance]() { return true; } get [t]() { return 1; } }
      const a = [1]; a[s] = 2; Object.seal(a); Object.defineProperty(Map, s, { value: 3, configurable: true });
      return [D(C, s), D(C, Symbol.hasInstance), 1 instanceof C, D(C.prototype, t), D(a, s), names(a), Map[s], D(Map, s), delete Map[s], Map[s], D(Symbol, "iterator"), E(() => { Symbol.iterator = 1; }), D(Symbol, "for")];`),
    T("iterators_defined_by_attributes", `
      const a = [1, 2], b = [1, 2], o = Object.freeze({ *[Symbol.iterator]() { yield* [1, 2]; } }), it = g();
      Object.defineProperty(a, Symbol.iterator, { value: function* () { yield 9; } });
      Object.defineProperty(b, Symbol.iterator, { get: () => function* () { yield 8; } });
      Object.defineProperty(it, "next", { value: () => ({ done: true }) });
      return [[...a], [...b], [...o], Math.max(...a), [...it].length, D(a, Symbol.iterator)];`),
    T("frozen_generators_run", `
      const it = Object.freeze(g()); function* own() { yield 1; } Object.freeze(own); const closed = Object.preventExtensions(g());
      return [[...it], Object.isFrozen(it), names(it), [...own()], E(() => { closed.x = 1; }), [...closed], D(own, "prototype")];`),
    T("generator_methods_and_attributes", `
      class B { static *gen() { yield this === B; } *m() { yield 5; } async *n() {} }
      return [D(B, "gen"), D(B.prototype, "m"), D(B.prototype.m, "prototype"), names(B.prototype.n), [...new B().m()], [...B.gen()], E(() => new g()), E(() => R.construct(g, [])), R.apply(g, null, []).next().value, [...R.construct(function () { return g(); }, [])]];`),
    T("overflow_inside_generators", `
      function* h() { try { yield* deep(0); } catch (e) { yield e.name; } } function deep(n) { return deep(n + 1); }
      function* k() { try { yield 1; } finally { (function f() { f(); })(); } } const it = k(); it.next();
      function* self() { yield* self(); } function* each() { for (const x of each()) yield x; }
      return [[...h()], E(() => it.return(5)), it.next().done, E(() => [...self()]), E(() => [...each()]), [...g()]];`),
    T("generators_in_conversions", `
      const o = { get a() { return [...g()]; }, toString() { return [...g()].join("-"); }, toJSON() { return [...g()]; } };
      return [o.a, \`\${o}\`, JSON.stringify(o), [1, 2].flatMap((x) => [...g()].map((y) => x * y)), "ab".replace(/[ab]/g, () => [...g()].join("")), [3, 1, 2].sort((x, y) => [...g()].length && x - y)];`),
    T("nested_loops_over_generators", `
      const r = []; for (const x of g()) { for (const y of g()) { if (y > 1) break; r.push(x + y); } }
      return [r, Object.fromEntries(Object.entries({ a: 1 }).values().map(([k, v]) => [k, v + 1]))];`),
    T("templates_in_generators", `
      const id = (x, ...v) => ({ x, v }); function* sites() { for (let i = 0; i < 3; i++) yield id\`a\${i}b\`.x; }
      const r = [...sites(), ...sites()]; class P { static #t = id\`p\`; static get() { return P.#t.x.raw[0]; } *[Symbol.iterator]() { yield id\`\${1}\`.v[0]; } }
      return [r.every((x) => x === r[0]), r[0].raw, P.get(), [...new P()], names(r[0]), D(r[0], "raw")[3], E(() => { r[0].raw[0] = 1; })];`),
    T("errors_name_the_variable", `
      const why = (f) => { try { return f(); } catch (e) { return e.message; } }; const up = () => later, add = () => later2 + 1; function* gen() { yield later; }
      const own = () => { const f = () => mine; const r = [why(f), why(() => { inner; let inner = 1; return () => inner; })]; let mine = 1; return r; };
      class A {} class B extends A { constructor() { const f = () => this; f(); super(); } }
      const r = [why(up), why(add), why(() => gen().next()), own(), why(() => { later3 = 1; }), why(() => typeof later), why(() => new B())]; let later = 1, later2 = 2, later3 = 3; return r;`),
    T("errors_name_the_callee", `
      const why = (f) => { try { return f(); } catch (e) { return e.message; } }; const v599 = 599, o = { a: { n: 1 }, x: 1, list: [1], f: () => ({}) }, k = "q"; let one = 1; const id = () => 1;
      class A { #p = 1; m() { this.#p(); } n() { this.nope(1); } } class B extends A { x() { super.x(); } }
      return [why(() => v599()), why(() => one(5)), why(() => { const q = 5; return one(q - 1); }), why(() => { const e = {}; e.foo(); }), why(() => o.a.foo(1, 2)), why(() => o.x()), why(() => o[k]()), why(() => o["x"]()), why(() => o[o.x]()), why(() => o.list[0]()), why(() => o.list[1.5].z),
        why(() => o[s]()), why(() => id()()), why(() => id(1)(2)), why(() => o.f().g()), why(() => o.f().g.h()), why(() => (() => 1)()()), why(() => "abc"()), why(() => "abc".foo()), why(() => 5..foo()), why(() => null()), why(() => undefined()), why(() => true.x()),
        why(() => o?.foo()), why(() => o?.a.b()), why(() => o.x?.()), why(() => o.a?.b(1)), why(() => o?.["x"]()), why(() => o?.[1]()), why(() => o.foo(...[1])), why(() => v599(...[1])), why(() => o[k](...[1])), why(() => (o.foo)()),
        why(() => new B().m()), why(() => new B().n()), why(() => new B().x()), why(function () { this(); }), why(() => { o.foo\`a\`; }), why(() => { v599\`a\`; }), why(() => Math.nope()), why(() => new Map().foo()), why(() => new o.x()), why(() => new o.x(...[1])), why(() => new v599()), why(() => new id()), why(() => new id), why(() => new (() => 1)())];`),
    T("symbols_in_text", `
      const o = { [Symbol.toPrimitive]: (h) => h };
      return [String.raw\`\${o}\`, escape(o), btoa(o), E(() => btoa(s)), E(() => String.raw\`\${s}\`), String.raw\`\${String(s)}\`];`),
    A("generators_promises_and_jobs", `
      const log = [], L = (x) => log.push(x);
      const as = async function* () { try { yield 1; await null; yield 2; } finally { L("fin"); } };
      queueMicrotask(() => L("m1"));
      const loop = (async () => { for await (const x of as()) { L(x); if (x === 2) break; } L("end"); })();
      queueMicrotask(() => L("m2"));
      Promise.any([Promise.reject(1), Promise.resolve(2)]).then((v) => L("any" + v));
      Promise.any([Promise.reject(1)]).catch((e) => L([e.name, e.errors, e.message]));
      Promise.race([as().next(), 5]).then((v) => L("race" + v));
      Promise.all([as().next(), g().next()]).then((v) => L(v));
      Promise.all((function* () { yield 1; throw new Error("x"); })()).catch((e) => L("all" + e.message));
      await loop; for (let i = 0; i < 20; i++) await null; return log;`),
    A("inputs_of_any_and_race_that_start_groups", `
      const log = []; const never = new Promise(() => {});
      for (const how of ["race", "any", "allSettled"]) {
        let settle; const p = new Promise((r) => settle = r); Promise[how]([p, p, never]).then((v) => log.push([how, typeof v]));
        settle({ get then() { Promise.all([never, 5]).then(() => log.push("wrong")); return undefined; } });
      }
      for (let i = 0; i < 20; i++) await null; return log;`),
    T("values_only_native_code_holds", `
      const out = new Set(), junk = (n) => { const a = []; for (let i = 0; i < n; i++) a.push({ i, s: "j" + i }); return a.length; };
      for (let i = 0; i < 200; i++) {
        const pairs = () => new Map([["k" + i, { v: "v" + i }]]).entries(), text = (t) => ({ toString() { junk(3); return t + (junk(2), i); } });
        const [[k, { v }]] = [...pairs()], [[k2, { v: v2 }]] = Array.from(pairs()), first = ["f" + i].entries().next();
        const json = JSON.stringify({ o: { get toJSON() { junk(3); return () => ({ s: "s" + i }); } } });
        const nums = new Float64Array(3); nums.set([text("1"), text("2"), text("3")]);
        out.add([k === k2 && k === "k" + i, v === v2 && v === "v" + i, first.value.join() === "0,f" + i, json === '{"o":{"s":"s' + i + '"}}',
          nums.join() === [1, 2, 3].map((n) => n + "" + i).join(), Math.max(...[text("4"), text("5")]) === +("5" + i), "a-b".replace(/[ab]/g, (c) => text(c)) === "a" + i + "-b" + i,
          [text("x"), text("y")].join() === "x" + i + ",y" + i, new Float32Array([text("6")])[0] === +("6" + i)].join());
      }
      return [...out];`),
    A("functions_their_getter_just_made", `
      const out = new Set(), junk = () => { const a = []; for (let i = 0; i < 4; i++) a.push("j" + i, (...x) => i + x.length); return a.length; };
      for (let i = 0; i < 60; i++) {
        const t = "t" + i, o = {
          get m() { const u = t + "m"; return (...a) => (junk(), u + a.join("")); }, get late() { const u = t + "l"; return async (...a) => { junk(); await null; return u + a.length; }; },
          get gen() { const u = t + "g"; return function* (...a) { junk(); yield u + a[0]; }; }, get K() { const u = t + "K"; return class { constructor(...a) { junk(); this.v = u + a.length; } }; },
          get [Symbol.iterator]() { let n = 0; return (...a) => ({ get next() { return (...b) => ({ done: n > 1, value: t + n++ + a.length + b.length }); } }); } };
        const got = [o.m(1, "a" + i), o["m"]("b" + i), o?.m(2), o.m(...["c" + i, 3]), o.m\`x\${"d" + i}y\`, o.m.call(null, "e" + i), new o.K(1, 2).v, new (o.K)(...[1]).v, [...o.gen("f" + i)], [...o], await o.late(1)];
        out.add(got.join().replaceAll(t, "T").replace(/([a-f])(\\d+)/g, (all, c, n) => +n === i ? c : all));
      }
      return [...out];`),
    T("arithmetic_on_typed_arrays", `
      const a = new Float32Array([1, 2]), b = new Float32Array([5]), c = new Float32Array(0), f = (x, y) => [x * y, x - y, x / y, x % y, x < y, x >= y];
      return [a, b, c].map((t) => [f(t, 2), f(2, t), -t, +t, ~t, t ** 2, t + 1, [t] * 1]);`),
    A("promises_whose_inputs_all_fail_settle", `
      let caught = 0, passed = 0;
      for (let i = 0; i < 300; i++) {
        Promise.any([Promise.reject(i)]).catch((e) => { caught += e.errors[0] === i; });
        Promise.allSettled([Promise.reject(i), i]).then((r) => { passed += r[0].reason === i && r[1].value === i; });
        if (i % 3 === 0) await null;
      }
      for (let i = 0; i < 20; i++) await null; return [caught, passed];`),
    T("many_objects_with_names_of_their_own", `
      let n = 0;
      for (let i = 0; i < 9000; i++) { const s = Symbol(), k = "own" + i, o = { [s]: i, [k]: s }; n += o[s] === i && o[k] === s && Object.keys({ ...o })[0] === k; }
      return n;`),
  ],
};

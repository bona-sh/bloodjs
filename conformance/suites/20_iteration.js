// `mk(n)` yields 0..n-1 and logs every call; `R(ret)` never ends and has `ret` as its `return` method.
const PRE = `const log = [], L = (...a) => { log.push(a); };
const mk = (n, name = "") => ({ [Symbol.iterator]() { let i = 0; return { next() { log.push(name + "n" + i); return i < n ? { value: i++, done: false } : { value: undefined, done: true }; }, return() { log.push(name + "r"); return {}; } }; } });
const I = (o) => ({ [Symbol.iterator]: () => o });
const R = (ret) => ({ [Symbol.iterator]: () => ({ next: () => ({ value: 1, done: false }), return: ret }) });
const t = (f) => { try { return ["ok", f()]; } catch (e) { return e.name || e; } };
`;
const T = (name, code) => ({ name, async: code.includes("await"), code: PRE + code });

export default {
  id: "20_iteration",
  title: "The Iteration Protocol and Built-in Iterators",
  spec: "ECMA-262 §7.4, §8.6.2, §14.7.5, §23.1.5, §24.1.5, §27.1",
  tests: [
    T("for_of_closes_on_early_exit", `
      for (const x of mk(2)) L(x);
      for (const x of mk(3)) { if (x === 1) break; }
      const f = () => { for (const x of mk(3)) if (x === 1) return "R" + x; }; L(f());
      L(t(() => { for (const x of mk(3)) throw new RangeError("e"); }));
      for (const x of mk(3)) { if (x < 2) continue; L("last"); }
      return log;`),
    T("nested_loops_and_labels", `
      outer: for (const a of mk(2, "A")) { for (const b of mk(2, "B")) { if (a) break outer; continue outer; } }
      for (const a of mk(2, "A")) for (const b of mk(1, "B")) L(a, b);
      out2: for (const a of mk(3, "A")) { try { for (const b of mk(3, "B")) { try { break out2; } finally { L("f1"); } } } finally { L("f2"); } }
      sw: for (const a of mk(3, "A")) switch (a) { case 1: break sw; default: L("d"); }
      return log;`),
    T("return_method_results", `
      const out = []; for (const ret of [() => 1, () => { throw new RangeError("r"); }, undefined, null, 7, () => ({})]) for (const f of [
        () => { for (const x of R(ret)) break; }, () => { for (const x of R(ret)) throw new SyntaxError("b"); }, () => { const [x] = R(ret); return x; },
        () => { const [x = 1, { y }] = R(ret); return x; }, () => (() => { for (const x of R(ret)) return 8; })(), () => new Map(R(ret)), () => Array.from(R(ret), () => { throw new URIError("u"); }),
      ]) out.push(t(f));
      return out;`),
    T("not_iterable", `
      const out = []; for (const bad of [5, null, undefined, {}, true, () => 1, Symbol()]) for (const f of [() => { for (const x of bad); }, () => [...bad], () => { const [x] = bad; }, () => new Set(bad), () => new Map(bad), () => Math.max(...bad), () => Object.fromEntries(bad)]) out.push(t(f));
      return out;`),
    T("bad_iterators", `
      const out = []; for (const bad of [I(1), I({}), I({ next: 1 }), I({ next: () => 1 }), I({ next() { throw new RangeError("x"); }, return() { L("no"); } }), { [Symbol.iterator]: 1 }, { get [Symbol.iterator]() { throw new URIError("g"); } }, I({ next: () => ({ get done() { throw new RangeError("d"); } }), return() { L("no"); } })])
        for (const f of [() => { for (const x of bad); }, () => [...bad], () => { const [x] = bad; }, () => Array.from(bad)]) out.push(t(f));
      return [out, log];`),
    T("done_is_converted_and_value_is_read_once", `
      let n = 0; const it = I({ next() { return { get done() { L("done"); return n > 1 ? "yes" : 0; }, get value() { L("value"); return n++; } }; } });
      return [[...it], log];`),
    T("next_is_read_once", `
      let i = 0; const it = { get next() { L("get"); return () => ({ value: i++, done: i > 4 }); }, [Symbol.iterator]() { return this; } };
      for (const x of it) L(x); return log;`),
    T("patterns_take_what_they_need", `
      const [a, b] = mk(5); L(a, b); const [c, ...d] = mk(4); L(c, d); const [] = mk(3); const [,] = mk(3); const [, , e] = mk(9); L(e); const [, f, ,] = mk(9); L(f); const [g = 5, h = 6] = mk(1); L(g, h);
      return log;`),
    T("patterns_interleave_with_defaults", `
      const [a = L("da"), , b = L("db")] = mk(1); const [[c] = [3], { x: d } = { x: 1 }] = I([undefined, { x: 9 }][Symbol.iterator]()); L(c, d);
      const o = {}, k = (x) => { L("key" + x); return x; }; [o[k("p")], o[k("q")] = L("dq")] = mk(1); L(o);
      return log;`),
    T("patterns_close_when_something_throws", `
      const boom = () => { throw new RangeError("boom"); };
      return [t(() => { const [a = boom()] = I({ next: () => ({}), return() { L("closed"); } }); }), t(() => { const [{ x }, [y]] = I({ next: () => ({ value: null }), return() { L("closed2"); } }); }),
        t(() => { const o = { set p(v) { throw new SyntaxError("set"); } }; [o.p] = mk(2); }), t(() => { let a; [a, ...{ length: a }] = mk(2); return a; }), log];`),
    T("patterns_in_parameters_and_loops", `
      const f = ([a, b] = mk(9), ...[c]) => [a, b, c]; L(f()); L(f(mk(1), 7)); let x, y;
      for (const [p, q] of [mk(3), "hé", new Map([[1, 2], [3, 4]]).values()]) L(p, q);
      for ([x, y] of [mk(3)]) L(x, y); for (const [p = 3, ...q] of [mk(0), mk(2)]) L(p, q);
      [x, ...y] = [1, 2, 3]; L(x, y); [x, y] = [y, x]; L(x, y);
      return log;`),
    T("consumers", `
      return [[...mk(3)], Math.max(...mk(4)), Array.from(mk(2)), Array.from(mk(3), (x, i) => x * 2 + i), [...new Set(mk(3))], new Map(I([[1, 2], [3, 4]].values())).get(3), Object.fromEntries(I([["z", 1]].values())), new WeakSet(I([{}].values())) instanceof WeakSet, new WeakMap(I([].values())) instanceof WeakMap, [0, ...mk(1), 9, ...mk(2)], Array.from({ length: 2, 0: "a", 1: "b" }), new Uint8Array(mk(3)).length, log];`),
    T("consumers_close_on_bad_items", `
      return [t(() => new Map(mk(2))), t(() => new WeakMap(mk(2))), t(() => Object.fromEntries(mk(2))), t(() => Array.from(mk(5), (x) => { if (x > 1) throw new RangeError("m"); })), log];`),
    T("promise_combinators", `
      const thenable = (v) => ({ then(f) { f(v); } });
      return [await Promise.all(mk(3)), await Promise.all(new Set([1, Promise.resolve(2), thenable(3)])), await Promise.race(mk(2)), (await Promise.allSettled(I([Promise.reject(1), 2].values()))).map((r) => r.status), await Promise.all(5).catch((e) => e.name), await Promise.all(I({ next() { throw new RangeError("n"); } })).catch((e) => e.name)];`),
    T("in_async_functions", `
      const f = async (n) => { for (const x of mk(9)) { await null; if (x === n) return x; if (x === 3) throw new RangeError("three"); } };
      L(await f(1)); L(await f(5).catch((e) => e.name)); L(await (async () => { for (const x of mk(9)) await Promise.reject(new SyntaxError("rej")); })().catch((e) => e.name));
      const g = async () => { const [a = await 5, b = await Promise.reject(8)] = I({ next: () => ({}), return() { L("closed"); return {}; } }); }; L(await g().catch((e) => e));
      return log;`),
    T("array_iterators", `
      const it = [5, 6].values(), a = [1]; const live = a.values(); a.push(2);
      return [it.next(), it.next(), it.next(), it.next(), it[Symbol.iterator]() === it, String(it), [...live], [...["a", "b"].entries()], [...["a", "b"].keys()], [][Symbol.iterator] === [].values, [][Symbol.iterator].name, typeof it.return, [...[1, 2, 3].values()].length, (() => { const i = [1].values(); [...i]; return [...i]; })()];`),
    T("array_iterator_stays_done", `
      const a = [1], it = a.values(); it.next(); it.next(); a.push(2, 3); return [it.next(), [...it]];`),
    T("string_iterators", `
      const it = "añ😀"[Symbol.iterator](); return [it.next(), it.next(), it.next(), it.next(), String(it), [..."h😀y"], (([a, ...b]) => [a, b])("h😀y"), "".constructor.prototype[Symbol.iterator].name];`),
    T("map_and_set_iterators", `
      const m = new Map([["a", 1], ["b", 2], ["c", 3]]), i = m.entries(); i.next(); m.delete("b"); m.set("d", 4); const s = new Set([1, 2]);
      return [[...i], i.next(), [...m.keys()], [...m.values()], [...s.entries()], [...s.keys()], String(m.values()), String(s.values()), m[Symbol.iterator] === m.entries, s[Symbol.iterator] === s.values, [...new Map([[1, 2]])[Symbol.iterator]()]];`),
    T("map_iterator_survives_clear", `
      const m = new Map([[1, 1], [2, 2]]), it = m.keys(); it.next(); m.clear(); m.set(7, 7); m.set(8, 8); const s = new Set([1, 2, 3]), out = []; for (const v of s.values()) { out.push(v); if (v < 3) s.delete(v), s.add(v + 10); } return [[...it], out];`),
    T("match_all", `
      const it = "a1b22".matchAll(/([a-z])(\\d+)/g); const first = it.next().value;
      return [first[1], first.index, [...it].map((m) => m[2]), it.next(), String(it), it[Symbol.iterator]() === it, Array.from("x-y".matchAll("-"), (m) => m.index)];`),
    T("typed_array_iterators", `
      const a = new Float32Array([1, 2, 3]), [x, ...r] = a; return [x, r, Array.isArray(r), [...a.entries()], [...a.keys()], a.values().next(), a[Symbol.iterator] === a.values, String(a.values())];`),
    T("iterator_prototypes", `
      const A = Object.getPrototypeOf([].values()), P = Object.getPrototypeOf(A), M = Object.getPrototypeOf(new Map().keys());
      return [Object.getPrototypeOf(M) === P, Object.getPrototypeOf([].keys()) === A, Object.keys([].values()), JSON.stringify([1].values()), [].values() instanceof Object, Reflect.ownKeys(A).map(String), typeof P[Symbol.iterator], A.next.name, A.next.length, t(() => A.next.call({})), t(() => A.next.call([])), Object.keys(A)];`),
    T("replaced_array_iterator", `
      const a = [1, 2, 3]; a[Symbol.iterator] = function () { let n = 0; return { next: () => ({ done: n++ > 1, value: "p" + n }) }; };
      const [q, w] = a; const seen = []; for (const x of a) seen.push(x); return [[...a], q, w, seen, Array.from(a), new Set(a).size, [].concat(a).length, a.map((x) => x)];`),
    T("replaced_prototype_iterator", `
      const orig = Array.prototype[Symbol.iterator], run = () => { const o = [], src = [7, 8], [m, n] = src; for (const x of [1, 2, 3]) o.push(x); return [o, m, n, [...src], Array.from(src), Math.max(...src)]; }, out = [run()];
      Array.prototype[Symbol.iterator] = function () { let i = this.length; return { next: () => (i ? { value: this[--i], done: false } : { done: true }) }; };
      try { out.push(run()); } finally { Array.prototype[Symbol.iterator] = orig; } out.push(run()); return out;`),
    T("replaced_next", `
      const A = Object.getPrototypeOf([].values()), next = A.next, run = () => { const o = [], src = [1, 2], [z] = src; for (const x of src) o.push(x); return [o, z, [...src]]; }, out = [run()];
      A.next = function () { const r = next.call(this); if (!r.done) r.value *= 10; return r; };
      try { out.push(run()); } finally { A.next = next; } out.push(run()); return out;`),
    T("for_in_and_arguments_never_ask_for_an_iterator", `
      const AP = Array.prototype, iter = AP[Symbol.iterator], IP = Object.getPrototypeOf([].values()), next = IP.next, slice = AP.slice, out = []; let asked = 0;
      const cases = [
        () => { let s = ""; for (const k in { a: 1, b: 2 }) s += k; return s; }, () => { let s = ""; for (var k in [5, 6]) s += k; return s; },
        () => { let s = "", o = {}; for (o.k in "xy") s += o.k; return s; }, () => { let s = "none"; for (let k in null) s += k; return s; },
        () => { let s = ""; for (const k in new Proxy({ p: 1, q: 2 }, {})) s += k; return s; }, () => { const f = {}; for (const k in { a: 1, b: 2 }) f[k] = () => k; return f.a() + f.b(); },
        () => { let s = ""; const o = Object.create({ z: 1 }); o.a = o.b = o.c = 1; for (const k in o) { s += k; delete o.b; } return s; },
        () => { let s = ""; a: for (const k in { a: 1, b: 2 }) for (const j in { x: 1, y: 2 }) { if (j === "y") continue a; try { s += k + j; } finally { s += "!"; } } return s; },
        () => { const g = (function* () { for (const k in { a: 1, b: 2 }) yield k; })(); return g.next().value + g.next().value + g.next().done; },
        () => { let n = 0; const o = { a: 1, b: 2, c: 3 }; for (let i = 0; i < 3000; i++) for (const k in o) n += o[k]; return n; },
        () => (function (a, ...r) { return arguments.length + "" + r.length + r[1]; })(1, 2, 3), () => (function (a, ...r) { return () => r[0] + arguments[2]; })(1, 2, 3)(),
        () => ((a, ...r) => r.length + "" + r[1])(1, 2, 3), () => ((s, ...v) => s.raw[0] + v[0] + v[1] + s[2])\`p\${1}q\${2}r\`,
        () => new (class extends (class { constructor(a, b) { this.n = a + b; } }) {})(1, 2).n,
      ];
      const wrong = function () { asked++; return { next: () => ({ done: true }) }; };
      const changes = [() => {}, () => { delete AP[Symbol.iterator]; delete IP.next; }, () => { AP[Symbol.iterator] = wrong; }, () => { IP.next = () => { asked++; return { done: true }; }; }, () => { AP.slice = wrong; }];
      for (let i = 0; i < changes.length; i++) for (let j = 0; j < cases.length; j++) {
        let r; changes[i](); try { r = cases[j](); } catch (e) { r = e.name; } finally { AP[Symbol.iterator] = iter; IP.next = next; AP.slice = slice; } out.push(r);
      }
      return [out, asked];`),
    T("for_in_in_async_code_never_asks_for_an_iterator", `
      const AP = Array.prototype, iter = AP[Symbol.iterator], out = [];
      const f = async () => { let s = ""; for (const k in { a: 1, b: 2 }) { await 0; s += k; } return s; };
      async function* g() { for (const k in { a: 1, b: 2 }) yield k; }
      for (const change of [() => { delete AP[Symbol.iterator]; }, () => { AP[Symbol.iterator] = () => { L("asked"); return { next: () => ({ done: true }) }; }; }]) {
        change(); let a, b; try { a = await f(); const it = g(); b = (await it.next()).value + (await it.next()).value + (await it.next()).done; } finally { AP[Symbol.iterator] = iter; } out.push(a, b);
      }
      return [out, log];`),
    T("iterating_while_changing", `
      const a = [1, 2, 3], o = []; for (const x of a) { o.push(x); if (x < 3) a.push(x * 10); if (o.length > 8) break; } const m = new Map([[1, 1]]), p = []; for (const [k] of m) { p.push(k); if (k < 4) { m.delete(k); m.set(k + 1, 1); } } return [o, p, [...m]];`),
  ],
};

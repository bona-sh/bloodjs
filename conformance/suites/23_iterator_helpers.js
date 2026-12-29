const PRE = `const log = [], L = (...a) => { log.push(a.length === 1 ? a[0] : a); };
const t = (f) => { try { return ["ok", f()]; } catch (e) { return e.name || e; } };
const make = (n, extra = {}) => { let i = 0; return { __proto__: Iterator.prototype, next(...a) { L("n" + a.length); return { value: ++i, done: i > n }; }, return(...a) { L("r" + a.length); return {}; }, ...extra }; };
`;
const T = (name, code) => ({ name, async: code.includes("await"), code: PRE + code });

export default {
  id: "23_iterator_helpers",
  title: "Iterator helpers",
  spec: "ECMA-262 §27.1.3, §27.1.4",
  tests: [
    T("lazy_methods", `
      return [[1, 2, 3, 4].values().filter((x) => x % 2).map((x) => x * 2).toArray(), [..."abcd"[Symbol.iterator]().drop(1).take(2)], [..."ab"].values().flatMap((x, i) => [x, i]).toArray(),
        new Map([[1, 2], [3, 4]]).entries().map(([k, v]) => k + v).toArray(), new Set([5, 6]).values().map((x, i) => [x, i]).toArray(), [..."a1b2".matchAll(/[0-9]/g).map((m) => m[0])],
        [...(function* () { yield* [1, 2, 3, 4, 5]; })().drop(1).filter((x) => x !== 3).take(2)]];`),
    T("eager_methods", `
      const v = () => [3, 1, 2].values();
      const seen = []; const r = v().forEach((x, i, ...more) => { seen.push([x, i, more.length]); return 9; });
      return [v().reduce((a, b) => a + b), v().reduce((a, b, i) => a + b + i, "s"), v().reduce((a, b) => [a, b], undefined), v().toArray(), r, seen, v().some((x) => x > 2), v().some((x) => x > 3), v().every((x) => x), v().every((x) => x > 1),
        v().find((x) => x < 3), v().find((x) => x > 3), [].values().some(() => 1), [].values().every(() => 0), [7].values().reduce(() => 0), t(() => [].values().reduce((a) => a)), [].values().reduce((a) => a, 4)];`),
    T("lazy_ones_ask_only_when_asked", `
      const it = make(3).map((x) => { L("m" + x); return x * 10; }); L("made");
      const a = it.next("lost"), b = it.next(), c = it.next(), d = it.next(), e = it.next();
      return [a, b, c, d, e, log];`),
    T("return_closes_the_source", `
      const out = [];
      for (const f of [(i) => i.map((x) => x), (i) => i.filter(() => 1), (i) => i.take(2), (i) => i.drop(1), (i) => i.flatMap((x) => [x, x])]) {
        const fresh = f(make(5)); out.push(fresh.return("v"), fresh.next(), fresh.return());
        const used = f(make(5)); out.push(used.next(), used.return("v"), used.next(), used.return()); L("|");
      }
      return [out, log];`),
    T("early_exit_closes_the_source", `
      const out = [];
      out.push(make(5).some((x) => x === 2), make(5).every((x) => x < 2), make(5).find((x) => x === 3)); L("|");
      for (const n of ["map", "filter", "flatMap", "forEach", "some", "every", "find", "reduce"]) { out.push(t(() => { const r = make(5)[n](() => { throw new RangeError(n); }); if (r) r.next(); })); L("|"); }
      for (const x of make(5).map((x) => x)) if (x === 2) break;
      const [p] = make(5).filter((x) => x > 1); out.push(p);
      return [out, log];`),
    T("take_and_drop", `
      const all = (i) => [...i];
      return [all(make(3).take(0)), all(make(3).take(2)), all(make(3).take(9)), all(make(3).take(Infinity)), all(make(3).drop(0)), all(make(3).drop(2)), all(make(3).drop(9)), all(make(3).drop(Infinity)), all(make(3).take("2")), all(make(3).take(1.9)), all(make(3).drop(-0.5)), log.join(" ")];`),
    T("take_and_drop_arguments", `
      const out = []; for (const n of ["take", "drop"]) for (const v of [-1, NaN, undefined, "x", -Infinity, null, true, {}, { valueOf() { L("v"); return 1; } }, 1n, Symbol()]) out.push(t(() => typeof make(1)[n](v)));
      return [out, log];`),
    T("take_asks_no_more_than_needed", `
      const it = make(5).take(2); it.next(); it.next(); L("|"); const r = it.next(); it.next();
      const none = make(5).take(0); L("none"); none.next(); none.next();
      return [r, log];`),
    T("argument_checks", `
      const out = []; for (const n of ["map", "filter", "flatMap", "forEach", "some", "every", "find", "reduce"]) for (const v of [undefined, null, 1, {}, "f"]) out.push(t(() => make(1)[n](v)));
      for (const n of ["map", "filter", "flatMap", "take", "drop", "forEach", "some", "every", "find", "reduce", "toArray"]) for (const v of [undefined, null, 1, "s"]) out.push(t(() => Iterator.prototype[n].call(v, () => 1)));
      return [out.every((x) => x === "TypeError"), out.length, log];`),
    T("next_is_read_once_after_the_checks", `
      const src = { __proto__: Iterator.prototype, get next() { L("get"); let i = 0; return function () { L(this === src); return { done: i++ > 1, value: i }; }; } };
      const bad = [t(() => src.map(1)), t(() => src.take(NaN))]; L("|");
      const it = src.map((x) => x); L("made"); const all = [...it];
      return [bad, all, log, t(() => ({ __proto__: Iterator.prototype }).map((x) => x).next()), t(() => ({ __proto__: Iterator.prototype, next: 5 }).toArray())];`),
    T("bad_results", `
      const r = (v) => ({ __proto__: Iterator.prototype, next: () => v });
      const c = (v) => make(3, { return: () => v });
      return [t(() => r(1).toArray()), t(() => r(null).map((x) => x).next()), t(() => c(1).map((x) => x).return()), t(() => { const i = c(1).map((x) => x); i.next(); return i.return(); }), t(() => c(1).find(() => 1)), t(() => c(1).find(() => { throw new RangeError(); })),
        t(() => make(3, { return: undefined }).take(1).return()), t(() => make(3, { return: 5 }).take(1).return())];`),
    T("flat_map", `
      const iter = (...a) => [...make(1).flatMap(() => a[0])];
      return [iter([1, [2]]), iter(new Set([1, 2])), iter({ i: 0, next() { return { value: this.i, done: this.i++ > 1 }; } }), t(() => iter("ab")), t(() => iter(5)), t(() => iter(undefined)), t(() => iter({})), t(() => iter({ [Symbol.iterator]: 5 })), t(() => iter({ [Symbol.iterator]: () => 5 }))];`),
    T("flat_map_closes_both", `
      const inner = () => make(3, { return() { L("inner"); return {}; } });
      const a = make(3).flatMap(inner); a.next(); a.next(); const r = a.return(); L("|");
      const b = make(3).flatMap(() => ({ [Symbol.iterator]() { throw new RangeError("i"); } })); const e = t(() => b.next()); L("|");
      const c = make(3).flatMap(() => ({ next() { throw new RangeError("n"); } })); const f = t(() => c.next()); L("|");
      const d = t(() => make(3).flatMap(() => 7).next());
      return [r, e, f, d, log];`),
    T("no_reentry", `
      let it; it = make(3).map(() => it.next()); const a = t(() => it.next());
      let k; k = make(3).map(() => k.return()); const b = t(() => k.next());
      return [a, b, log, it.next(), k.next()];`),
    T("prototype_of_helpers", `
      const h = [1].values().map((x) => x), p = Object.getPrototypeOf(h);
      return [String(h), typeof h.next, typeof h.return, typeof h.throw, h[Symbol.iterator]() === h, h instanceof Iterator, Object.getPrototypeOf(p) === Iterator.prototype, p === Object.getPrototypeOf([1].values().take(1)), Object.hasOwn(p, "next"), Object.hasOwn(p, "map"), Object.keys(h), Reflect.ownKeys(h).length,
        t(() => h.return.call({})), t(() => h.next.call([].values()))];`),
    T("iterator_constructor", `
      class Up extends Iterator { constructor(n) { super(); this.n = n; } next() { return { value: this.n, done: this.n-- <= 0 }; } }
      class Bare extends Iterator {}
      const u = new Up(3);
      return [typeof Iterator, Iterator.name, Iterator.length, t(() => new Iterator()), t(() => Iterator()), u instanceof Iterator, u instanceof Up, [...u.map((x) => x * 2)], [...new Up(2)], String(new Bare()), t(() => new Bare().toArray()), new Bare() instanceof Iterator,
        Iterator.prototype.constructor === Iterator, Iterator.prototype[Symbol.toStringTag], Object.keys(Iterator.prototype), [].values() instanceof Iterator, (function* () {})() instanceof Iterator, [] instanceof Iterator, ({}) instanceof Iterator, 5 instanceof Iterator,
        Iterator.prototype.isPrototypeOf(new Map().keys()), Object.getPrototypeOf(Object.getPrototypeOf([].values())) === Iterator.prototype];`),
    T("names_and_lengths", `
      const names = ["map", "filter", "flatMap", "take", "drop", "reduce", "toArray", "forEach", "some", "every", "find"];
      // Node 26.15.1 lacks these proposals. Blood's own regression requires the extended list.
      const proto = Iterator.prototype, actual = Object.getOwnPropertyNames(proto).sort();
      const common = ["constructor", ...names].sort(), extensions = ["chunks", "includes", "join", "windows"];
      const exact = (expected) => actual.length === expected.length && expected.every((n, i) => actual[i] === n);
      if (!exact(common)) {
        if (!exact([...common, ...extensions].sort())) throw new Error("Unexpected Iterator.prototype names: " + actual);
        for (const n of extensions) {
          const d = Object.getOwnPropertyDescriptor(proto, n);
          if (!d.writable || d.enumerable || !d.configurable || typeof d.value !== "function")
            throw new Error("Invalid Iterator.prototype." + n);
          for (const [key, value] of [["name", n], ["length", 1]]) {
            const prop = Object.getOwnPropertyDescriptor(d.value, key);
            if (!prop || prop.value !== value || prop.writable || prop.enumerable || !prop.configurable)
              throw new Error("Invalid Iterator.prototype." + n + "." + key);
          }
        }
      }
      return [names.map((n) => [proto[n].name, proto[n].length]), Iterator.from.name, Iterator.from.length];`),
    T("iterator_from", `
      const own = { i: 0, next(...a) { L("n" + a.length, this === own); return { value: this.i, done: this.i++ > 1, extra: 1 }; } };
      const w = Iterator.from(own), p = Object.getPrototypeOf(w); const r = w.next("x");
      const gen = (function* () { yield 1; })(), arr = [1, 2];
      return [r, [...w], w === own, w instanceof Iterator, Object.hasOwn(p, "next"), Object.hasOwn(p, "return"), Object.getPrototypeOf(p) === Iterator.prototype, typeof w.throw, w.return("v"), Iterator.from(gen) === gen, [...Iterator.from(arr)], [...Iterator.from("a😀")], Iterator.from(new Set([4])).map((x) => x + 1).toArray(),
        [undefined, null, 1, true, Symbol(), 1n].map((v) => t(() => Iterator.from(v))), t(() => Iterator.from({ [Symbol.iterator]: 1 })), t(() => Iterator.from({ [Symbol.iterator]: () => 1 })), t(() => Iterator.from({}).next()), log];`),
    T("iterator_from_return", `
      const w = Iterator.from({ next: () => ({ value: 1, done: false }), return(...a) { L("r" + a.length); return "raw"; } });
      const a = w.return("lost"); for (const f of [() => { for (const x of w) break; }, () => w.take(1).return()]) L(t(f));
      const k = Iterator.from({ next: () => ({ value: 1, done: false }) }); let n = 0; for (const x of k) if (++n > 2) break; for (const x of k) { n += 10; break; }
      return [a, n, log, t(() => w.next.call({})), t(() => w.return.call([].values()))];`),
    T("scripts_can_add_and_replace", `
      const old = Iterator.prototype.map; Iterator.prototype.map = function (f) { L("mine"); return old.call(this, f); };
      Iterator.prototype.sum = function () { return this.reduce((a, b) => a + b, 0); };
      const r = [[1, 2].values().map((x) => x + 1).sum(), (function* () { yield 4; yield 5; })().sum()]; Iterator.prototype.map = old; delete Iterator.prototype.sum;
      return [r, log, typeof [].values().sum];`),
    T("long_chains", `
      let it = Array.from({ length: 50 }, (_, i) => i).values(); for (let i = 0; i < 20; i++) it = it.map((x) => x + 1).filter((x) => x % 7 !== i);
      function* nat() { let i = 0; try { for (;;) yield i++; } finally { L("end"); } }
      return [it.toArray(), nat().filter((x) => x % 3 === 0).map((x) => x * x).drop(2).take(4).toArray(), log];`),
    T("promise_any", `
      const w = (v, n, bad) => new Promise((f, r) => { let p = Promise.resolve(); while (n--) p = p.then(() => 0); p.then(() => bad ? r(v) : f(v)); });
      const all = [await Promise.any([w(1, 5), w(2, 2), w(3, 1, true)]), await Promise.any([Promise.reject(1), 9]), await Promise.any(new Set([w("a", 1)]))];
      await Promise.any(5).catch((e) => L(e.name)); for (const list of [[], [w(1, 3, true), w(2, 1, true)]]) await Promise.any(list).then(L, (e) => L(e.name, e.message, e.errors, e instanceof AggregateError, Object.keys(e)));
      return [all, log, Promise.any.length];`),
    T("aggregate_error", `
      const e = new AggregateError(new Set([1, 2]), "m", { cause: 3 }), n = AggregateError([]); class My extends AggregateError {} const m = new My([4], "x");
      return [e.errors, e.message, e.cause, e.name, String(e), Object.keys(e), Object.hasOwn(e, "errors"), e instanceof Error, n.errors, Object.hasOwn(n, "message"), m.errors, m instanceof AggregateError, m.message, Object.keys(m), AggregateError.length, AggregateError.name, t(() => new AggregateError(5)), Object.getPrototypeOf(AggregateError.prototype) === Error.prototype];`),
  ],
};

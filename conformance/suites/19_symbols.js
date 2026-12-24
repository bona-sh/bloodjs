const T = (name, code) => ({ name, code });
const THROWN = "const thrown = (f) => { try { return ['ok', f()]; } catch (e) { return [e.name, e.message]; } };\n";
const E = (name, code) => ({ name, code: THROWN + code });

export default {
  id: "19_symbols",
  title: "Symbols and Symbol-Keyed Properties",
  spec: "ECMA-262 §20.4, §6.1.5",
  tests: [
    T("creation_description_and_text", `
      const a = Symbol("a"), b = Symbol(), c = Symbol(""), d = Symbol(undefined), e = Symbol(42);
      return [a.description, b.description, c.description, d.description, e.description, a.toString(), String(b), String(e), typeof a, a === Symbol("a"), a === a.valueOf()];`),
    T("registry", `
      const s = Symbol.for("app"); return [s === Symbol.for("app"), Symbol.keyFor(s), Symbol.keyFor(Symbol("app")), s.description, s.toString(), Symbol.for("") === Symbol.for(""), Symbol.keyFor(Symbol.for("a:b")), Symbol.keyFor(Symbol.iterator)];`),
    T("well_known_symbols_exist", `
      return ["iterator", "asyncIterator", "hasInstance", "toPrimitive", "toStringTag", "species", "match", "matchAll", "replace", "search", "split", "isConcatSpreadable", "unscopables"].map((n) => [typeof Symbol[n], String(Symbol[n]), Symbol[n] === Symbol[n]]);`),
    E("errors", `
      const s = Symbol("x"), o = {};
      return [thrown(() => new Symbol()), thrown(() => s + ""), thrown(() => \`\${s}\`), thrown(() => +s), thrown(() => s * 2), thrown(() => s | 0), thrown(() => s < 1), thrown(() => Math.max(s)), thrown(() => Symbol.keyFor("x")), thrown(() => Number(s)), thrown(() => [s].join()), thrown(() => o[s]())[0], thrown(() => null[s]), thrown(() => { undefined[s] = 1; }), thrown(() => "a".repeat(s)), thrown(() => parseInt(s))];`),
    T("equality_and_truth", `
      const a = Symbol("k"), b = Symbol("k"); return [a == a, a == b, a === b, a != b, a == "Symbol(k)", a == null, !a, a ? 1 : 2, Object.is(a, a), [a, b].indexOf(b), [a].includes(a), typeof (a || 1), a && 3];`),
    T("keys_stay_out_of_listings", `
      const s = Symbol("s"), o = { a: 1, [s]: 2, b: 3 }; const seen = []; for (const k in o) seen.push(k);
      return [seen, Object.keys(o), Object.values(o), Object.entries(o), JSON.stringify(o), Object.getOwnPropertyNames(o), Object.getOwnPropertySymbols(o).length, Object.getOwnPropertySymbols(o)[0] === s, Reflect.ownKeys(o).map(String), o[s]];`),
    T("json_leaves_symbols_out", `
      return [JSON.stringify({ a: Symbol("x"), b: 1 }), JSON.stringify([Symbol("x"), 1]), JSON.stringify(Symbol("x")) === undefined, JSON.stringify({ a: 1 }, [Symbol("a"), "a"])];`),
    T("read_write_in_delete", `
      const s = Symbol(), t = Symbol(), o = {}; o[s] = 1; o[s]++; o[s] += 5; const r = [o[s], s in o, t in o, o[t], o.hasOwnProperty(s), Object.hasOwn(o, t), o.propertyIsEnumerable(s), delete o[s], s in o, o[s]];
      o[t] ??= 4; o[t] &&= 6; return [...r, o[t], o?.[t]];`),
    T("methods_accessors_and_names", `
      const s = Symbol("go"), n = Symbol(), o = { [s](x) { return [this === o, x]; }, get [n]() { return this.v; }, set [n](x) { this.v = x * 2; }, v: 1, [Symbol("fn")]: function () {}, [Symbol("ar")]: () => 0 };
      const before = o[n]; o[n] = 21; const syms = Object.getOwnPropertySymbols(o);
      return [o[s](5), before, o[n], o[s].name, syms.length, o[syms[2]].name, o[syms[3]].name, { [n]() {} }[n].name];`),
    T("class_members", `
      const m = Symbol("m"), st = Symbol("st"), g = Symbol("g");
      class A { [m]() { return "m"; } static [st]() { return "st"; } get [g]() { return "g"; } plain() {} }
      class B extends A { [m]() { return "b" + super[m](); } }
      const b = new B(); const seen = []; for (const k in b) seen.push(k);
      return [new A()[m](), A[st](), B[st](), b[g], b[m](), A.prototype[m].name, A[st].name, seen, Object.keys(A.prototype), Reflect.ownKeys(A.prototype).map(String), Object.getOwnPropertySymbols(b).length];`),
    T("inherited_through_prototypes", `
      const s = Symbol(), base = { [s]: 1 }, o = Object.create(base); const r = [o[s], s in o, Object.hasOwn(o, s)]; o[s] = 2; return [...r, o[s], base[s], Object.getOwnPropertySymbols(o).length];`),
    T("assign_spread_and_rest_copy_symbols", `
      const s = Symbol("s"), t = Symbol("t"), src = { a: 1, [s]: 2, [t]: 3 };
      const { [t]: tt, ...rest } = src; return [Object.assign({}, src)[s], { ...src }[s], tt, rest[s], rest[t], rest.a, Object.getOwnPropertySymbols(rest).length];`),
    T("define_property", `
      const s = Symbol("s"), o = {}; Object.defineProperty(o, s, { value: 1, enumerable: false }); Object.defineProperty(o, Symbol("g"), { get() { return 7; }, enumerable: true });
      const syms = Object.getOwnPropertySymbols(o); return [o[s], o[syms[1]], Object.assign({}, o)[s], syms.map(String), o.propertyIsEnumerable(s)];`),
    T("on_arrays_functions_and_maps", `
      const s = Symbol("s"), a = [1, 2], f = () => {}; a[s] = "x"; f[s] = "y";
      const m = new Map([[s, 1]]), set = new Set([s, s, Symbol("s")]);
      return [a[s], a.length, Object.keys(a), JSON.stringify(a), f[s], Object.getOwnPropertySymbols(a).length, m.get(s), m.has(Symbol("s")), set.size, set.has(s)];`),
    T("reflect", `
      const s = Symbol("s"), o = { z: 1, 1: 2, [s]: 3 }; Reflect.set(o, s, 9); return [Reflect.get(o, s), Reflect.has(o, s), Reflect.has(o, Symbol("s")), Reflect.ownKeys(o).map(String), Reflect.ownKeys([1]).map(String)];`),
    T("from_entries_and_switch", `
      const s = Symbol("s"), o = Object.fromEntries([[s, 1], ["a", 2]]); const pick = (v) => { switch (v) { case "s": return 1; case s: return 2; default: return 3; } };
      return [o[s], o.a, pick(s), pick(Symbol("s")), pick("s")];`),
    E("to_primitive", `
      const hints = [], o = { [Symbol.toPrimitive](h) { hints.push(h); return h === "number" ? 42 : h; } };
      const r = [+o, o + "", \`\${o}\`, o * 2, o > 41, o == "default", { default: 1 }[o], [1, 2, 3].at({ [Symbol.toPrimitive]: () => 1 }), String(o), Number(o)];
      class P { [Symbol.toPrimitive]() { return 1; } }
      return [r, hints, thrown(() => +{ [Symbol.toPrimitive]: () => ({}) }), thrown(() => +{ [Symbol.toPrimitive]: 1 })[0], +{ [Symbol.toPrimitive]: undefined, valueOf: () => 5 }, new P() + 1, thrown(() => +{ valueOf: () => Symbol() })];`),
    E("has_instance", `
      class Even { static [Symbol.hasInstance](n) { return n % 2 === 0; } } class Sub extends Even {}
      const odd = { [Symbol.hasInstance]: (n) => n % 2 };
      return [2 instanceof Even, 3 instanceof Even, 4 instanceof Sub, 3 instanceof odd, 2 instanceof odd, thrown(() => 1 instanceof { [Symbol.hasInstance]: 1 })[0]];`),
    T("to_string_tag", `
      class A { get [Symbol.toStringTag]() { return "Aye"; } } const show = (v) => Object.prototype.toString.call(v);
      return [String(new A()), \`\${new A()}\`, show(new A()), show({ [Symbol.toStringTag]: "T" }), show({ [Symbol.toStringTag]: 1 }), show(Symbol()), new Map()[Symbol.toStringTag], new Set()[Symbol.toStringTag], new Uint8Array(1)[Symbol.toStringTag], Promise.resolve()[Symbol.toStringTag], Symbol()[Symbol.toStringTag], [][Symbol.toStringTag]];`),
    T("private_state_with_symbols", `
      const Counter = (() => { const n = Symbol("n"); return class { constructor() { this[n] = 0; } inc() { return ++this[n]; } }; })();
      const c = new Counter(); c.inc(); c.inc(); return [c.inc(), JSON.stringify(c), Object.keys(c)];`),
    T("computed_keys_convert_once", `
      const log = []; const k = (n) => ({ toString() { log.push(n); return n; } });
      const o = { [k("a")]: 1, [k("b")]() {}, get [k("c")]() { return 3; }, [k("d")]: () => 0 }; class C { [k("e")]() {} static get [k("f")]() { return 6; } }
      return [log, o.a, o.b.name, o.c, o.d.name, C.prototype.e.name, C.f];`),
  ],
};

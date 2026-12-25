// `undefined`, `NaN` and `Infinity` as names, what the global object inherits, and the library functions as values.
import { MISSING_BUILT_INS } from "../builtins.mjs";

const T = (name, code) => ({ name, strict: true, code });
const S = (name, code) => ({ name, code });
const A = (name, code) => ({ name, strict: true, async: true, code });
const TRY = "const t = f => { try { return f(); } catch (e) { return e.name; } };";

export default {
  id: "35_names_globals",
  title: "Names, the Global Object & the Library",
  spec: "ECMA-262 §8.6, §9.3, §13.1, §13.15, §19.1, §19.2",
  tests: [
    T("undefined_as_a_parameter", `return [(function (window, undefined) { return undefined === void 0; })(1), (function (undefined) { return undefined; })(7), (undefined => undefined)(4),
      ((a, undefined = 3) => undefined)(), (({ undefined = 2 }) => undefined)({}), (([undefined]) => undefined)([5]), ((...undefined) => undefined.length)(1, 2)];`),
    T("the_value_undefined_is_not_the_parameter", `return (function (undefined) { let x; var y; const [, z] = [1, , 3]; const o = {}; return [x, y, z, o.none, void 0, undefined, o?.a, (() => {})()]; })(7);`),
    T("undefined_as_a_variable", `const a = (() => { var undefined; return undefined; })(), b = (() => { var undefined = 5; return undefined; })(), c = (() => { let undefined = 6; return (() => undefined)(); })(); const d = (() => { const undefined = 1; { let undefined = 2; } return undefined; })();
      const e = (() => { let undefined = 1; undefined += 2; undefined++; return undefined; })(); return [a, b, c, d, e];`),
    T("undefined_as_a_function_or_class", `const f = (() => { function undefined() { return 3; } return undefined(); })(), g = (function undefined() { return typeof undefined; })(), h = (() => { class undefined { static a = 4; } return undefined.a; })(); function* undefined() { yield 1; } return [f, g, h, undefined().next().value];`),
    T("undefined_in_catch_loops_and_patterns", `const out = []; try { throw 8; } catch (undefined) { out.push(undefined); } for (const undefined of [3]) out.push(undefined); for (let undefined = 0; undefined < 2; undefined++) out.push(undefined); for (var undefined in { k: 1 }) out.push(undefined);
      { const { undefined } = { undefined: 9 }; out.push({ undefined }); } { const { a: undefined } = { a: 5 }; out.push(undefined); } { const [undefined, ...NaN] = [1, 2]; out.push(undefined, NaN); } { let undefined, NaN; [undefined, NaN] = [4, 5]; ({ undefined } = { undefined: 6 }); out.push(undefined, NaN); } return out;`),
    T("nan_and_infinity_as_names", `return [(function (NaN, Infinity) { return NaN + Infinity; })(1, 2), (() => { try { throw 1; } catch (NaN) { return NaN; } })(), (() => { var Infinity; return Infinity; })(), (() => { function NaN() { return 2; } return NaN(); })(), (() => { let NaN = 3; return -NaN; })(), (() => { const Infinity = 4; return -Infinity; })()];`),
    T("a_name_before_its_declaration", `${TRY} return [t(() => { undefined; let undefined = 3; }), t(() => { typeof NaN; const NaN = 3; }), t(() => { const undefined = 1; undefined = 2; })];`),
    T("the_global_values_cannot_change", `${TRY} return [t(() => { undefined = 1; }), t(() => { undefined++; }), t(() => { [undefined] = [1]; }), t(() => { ({ undefined } = { undefined: 1 }); }), t(() => { for (undefined of [1]); }), t(() => { NaN += 1; }), t(() => { undefined ??= 1; }), t(() => { Infinity ||= 1; }),
      typeof undefined, undefined, NaN, Infinity, t(() => undefined.x), t(() => undefined()), t(() => { undefined: for (;;) break undefined; return 1; }), delete { undefined }.undefined];`),

    T("the_global_object_inherits", `const g = globalThis; return [g.toString === Object.prototype.toString, g.hasOwnProperty('Math'), g.hasOwnProperty('nope'), g['has' + 'OwnProperty']('JSON'), 'toString' in g, Object.hasOwn(g, 'toString'), g.constructor === Object, g.valueOf() === g, g.nope, 'nope' in g, g?.toString?.name, typeof g.isPrototypeOf];`),
    T("bare_names_that_the_global_object_inherits", `${TRY} return [hasOwnProperty.call({ a: 1 }, 'a'), hasOwnProperty === Object.prototype.hasOwnProperty, toString.call([]), toString(), typeof valueOf, typeof isPrototypeOf, propertyIsEnumerable.call([1], 0), constructor === Object, typeof __proto__, typeof nope, t(() => nope), t(() => valueOf())];`),
    T("bare_names_see_changes_of_the_prototype", `${TRY} const P = Object.prototype; P.extra = 5; P.none = undefined; const out = []; for (let i = 0; i < 3; i++) out.push(extra, globalThis.extra, typeof extra, none, typeof none);
      delete P.extra; delete P.none; out.push(typeof extra, t(() => extra), t(() => none), globalThis.extra); return out;`),
    T("own_globals_come_first", `${TRY} const out = [t(() => { valueOf = 1; })]; globalThis.valueOf = 7; out.push(valueOf, globalThis.valueOf, Object.hasOwn(globalThis, 'valueOf')); valueOf = 8; out.push(valueOf); delete globalThis.valueOf; out.push(typeof valueOf, valueOf === Object.prototype.valueOf); return out;`),
    T("destructuring_the_global_object", `const { hasOwnProperty: h, valueOf: v, Math: m, nope = 4 } = globalThis; return [typeof h, typeof v, m === Math, nope];`),

    T("built_ins_that_every_host_has", `return ${MISSING_BUILT_INS};`),
    T("library_functions_as_values", `const all = [[Array.prototype, 'toSorted toReversed toSpliced with'], [Set.prototype, 'union intersection difference symmetricDifference isSubsetOf isSupersetOf isDisjointFrom'], [Object, 'groupBy'], [Map, 'groupBy']];
      return all.map(([o, names]) => names.split(' ').map(n => { const f = o[n], d = Object.getOwnPropertyDescriptor(o, n); return [n, typeof f, f.name, f.length, f === o[n], n in o, d.writable, d.configurable, 'prototype' in f]; })).concat(['toSorted', 'toReversed', 'with'].map(n => { const f = Uint8Array.prototype[n]; return [f.name, f.length, f === Float32Array.prototype[n], n in new Uint8Array(1)]; }));`),
    T("library_functions_by_computed_names", `const n = 'to' + 'Sorted'; const a = [3, 1, 2]; const f = a[n]; return [a[n](), f.call([2, 1]), f.apply([5, 4], []), f.bind([9, 8])(), a, Object.keys(a), n in a, 'wi' + 'th' in new Uint8Array(1), Reflect.get(a, n) === f];`),
    T("library_functions_can_be_replaced", `const own = Array.prototype.toSorted, set = Set.prototype.union; Array.prototype.toSorted = function () { return 'mine'; }; Set.prototype.union = () => 'u'; const out = [[1].toSorted(), new Set().union(new Set())]; delete Array.prototype.toSorted; out.push(typeof [].toSorted); Array.prototype.toSorted = own; Set.prototype.union = set; out.push([2, 1].toSorted(), [...new Set([1]).union(new Set([2]))]);
      const g = Object.groupBy; Object.groupBy = () => 'g'; out.push(Object.groupBy([1], x => x)); Object.groupBy = g; out.push(Object.keys(Object.groupBy([1, 2], x => 'k' + x))); return out;`),
    T("groups_have_no_prototype", `const g = Object.groupBy([1, 2, 3], x => (x % 2 ? 'toString' : 'even')); const m = Map.groupBy([1, 2, 3], x => x % 2); return [Object.getPrototypeOf(g), g.toString, g.valueOf, Object.keys(g), [...m]];`),
    T("typed_array_from_and_of_are_inherited", `return [Object.hasOwn(Uint8Array, 'from'), Uint8Array.from === Int8Array.from, Uint8Array.of === Float64Array.of, Array.from(Uint8Array.from([1, 2], x => x * 2)), Array.from(Float32Array.of(1.5, 2)), Uint8Array.from({ length: 2, 0: 7, 1: 8 }).constructor === Uint8Array];`),
    T("library_functions_refuse_bad_receivers", `${TRY} return [t(() => Array.prototype.toSorted.call(null)), t(() => Set.prototype.union.call([], new Set())), t(() => new Set().union([])), t(() => [1].toSorted(5)), t(() => [1].with(3, 1)), t(() => new Uint8Array(1).with(1, 1)), t(() => Object.groupBy(null, x => x))];`),
    A("a_library_function_that_runs_callbacks_that_use_it", `const f = (n) => [3, 1, 2].toSorted((a, b) => (n && f(n - 1)) ? a - b : b - a); const g = structuredClone({ a: [1, { b: new Map([[1, new Set([2])]]) }], d: new Date(5) }); await 0; return [f(4), g.a[1].b.get(1).has(2), g.d.getTime(), Object.keys(Object.groupBy('abca', c => c.toUpperCase()))];`),
    S("names_in_sloppy_code", `var undefined; const o = { undefined: 1, NaN: 2 }; function f(undefined, NaN) { return [undefined, NaN, arguments.length]; } return [undefined, f(1, 2), o.undefined, o.NaN];`),
  ],
};
